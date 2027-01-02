#include <browser-panel.hpp>
#include <obs-frontend-api.h>
#include <util/config-file.h>
#include <QCheckBox>
#include <QChildEvent>
#include <QDialog>
#include <QDialogButtonBox>
#include <QDockWidget>
#include <QElapsedTimer>
#include <QRegularExpression>
#include <QGridLayout>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLabel>
#include <QMainWindow>
#include <QMessageBox>
#include <QPointer>
#include <QPushButton>
#include <QScrollArea>
#include <QSettings>
#include <QTemporaryDir>
#include <QTimer>
#include <QUrl>
#include <QVBoxLayout>
#include "script.hpp"

OBS_DECLARE_MODULE()

namespace {
QPointer<QObject> controller;
constexpr int Mute = 1, Lowest = 2;

QMainWindow *mainWindow()
{
    return static_cast<QMainWindow *>(obs_frontend_get_main_window());
}

QString settingsPath()
{
#if DOCK_LAB
    if (qEnvironmentVariableIsSet("DOCK_TEST_SETTINGS")) {
        static QTemporaryDir folder;
        return folder.filePath("docks.ini");
    }
#endif
    BPtr<char> path = obs_module_config_path("docks.ini");
    return QString::fromUtf8(path.Get());
}

struct Panel {
    QString id, title, host, platform, startup;
    int flags;
    QPointer<QWidget> widget;
};

QList<Panel> panels()
{
    QList<Panel> result;
    auto *main = mainWindow();
    if (!main) return result;
    const char *json = config_get_string(obs_frontend_get_user_config(), "BasicWindow", "ExtraBrowserDocks");
    if (!json) return result;
    QHash<QString, QString> hosts;
    QHash<QString, QString> startup;
    for (const auto &item : QJsonDocument::fromJson(json).array()) {
        const auto o = item.toObject();
        QString url = o["url"].toString();
        if (!url.contains("://")) url.prepend("https://");
        const QUrl parsed(url);
        const QString id = o["uuid"].toString();
        if (parsed.scheme() == "https" || (DOCK_LAB && parsed.host() == "127.0.0.1"))
            hosts.insert(id, parsed.host());
        // OBS 33 的 Twitch 後台面板使用同一個啟動腳本欄位設定 referrer。
        if (parsed.host().endsWith("twitch.tv") && parsed.path().startsWith("/popout/") &&
            url.contains("dashboard/live")) {
            const auto user = parsed.path().section('/', 2, 2);
            const auto ref = QJsonDocument(QJsonArray{"https://twitch.tv/" + user + "/dashboard/live"})
                                 .toJson(QJsonDocument::Compact);
            startup.insert(id, "Object.defineProperty(document,'referrer',{get:()=>" +
                               QString::fromUtf8(ref) + "[0]});\n");
        }
    }
    QSettings prefs(settingsPath(), QSettings::IniFormat);
    for (auto *dock : main->findChildren<QDockWidget *>()) {
        if (!dock->inherits("BrowserDock")) continue;
        const auto id = dock->property("uuid").toString();
        const auto host = hosts.value(id);
        auto *w = dock->widget();
        if (id.isEmpty() || host.isEmpty() || !w || !w->inherits("QCefWidget")) continue;
        const auto title = dock->windowTitle();
        QString platform;
        if (host == "www.twitch.tv" || host == "twitch.tv") platform = "Twitch";
        if (host == "www.youtube.com" || host == "youtube.com") platform = "YouTube";
        if (host == "www.kick.com" || host == "kick.com") platform = "KICK";
#if DOCK_LAB
        if (host != "127.0.0.1") continue;
        if (title == "Twitch" || title == "YouTube" || title == "KICK") platform = title;
        if (!dock->isVisible()) dock->show();
#endif
        const int defaults = !platform.isEmpty() && title == platform ? Mute | Lowest : 0;
        const int allowed = platform.isEmpty() ? Mute : Mute | Lowest;
        const int flags = prefs.value(id + "/" + host, defaults).toInt() & allowed;
        result.append(Panel{id, title, host, platform, startup.value(id), flags, w});
    }
    return result;
}

// QCefWidget 只公開標題與 URL 訊號。僅接受固定事件及數字欄位，不記錄原始標題。
class MediaLog final : public QObject {
    Q_OBJECT
    QElapsedTimer window;
    int count = 0;
public:
    explicit MediaLog(QWidget *widget) : QObject(widget)
    {
        window.start();
        if (!connect(widget, SIGNAL(titleChanged(QString)), this, SLOT(receive(QString))))
            blog(LOG_WARNING, "[obs-browser-dock-manager] 無法接收面板事件");
    }
public slots:
    void receive(const QString &title)
    {
        if (!title.startsWith("OBDM|") || title.size() > 160) return;
        const auto platform = parent()->property("dockManagerPlatform").toString();
        if (platform.isEmpty()) return;
        static const QRegularExpression pattern(
            R"(^OBDM\|([0-9]{1,16})\|([0-9]{1,9})\|([0-9]{1,8})\|(page|video|audio)\|)"
            R"((ready|reset|catchup|loadstart|emptied|loadedmetadata|play|playing|waiting|pause|ended|error|resize|volumechange|)"
            R"(mute|skipMute|skipQuality|qualityStart|noGear|menuOpen|noQuality|noOptions|cancelled|selected|failed|limited))"
            R"(\|([01])\|([0-4])\|([0-9]{1,5})\|([0-9]{1,5})\z)");
        const auto m = pattern.match(title);
        if (!m.hasMatch()) return;
        if (window.elapsed() >= 60000) { window.restart(); count = 0; }
        if (++count > 120) {
            if (count == 121) blog(LOG_WARNING, "[obs-browser-dock-manager] %s 暫時限制日誌量", qPrintable(platform));
            return;
        }
        blog(LOG_INFO, "[obs-browser-dock-manager] %s page=%s seq=%s player=%s kind=%s event=%s muted=%s ready=%s height=%s value=%s",
             qPrintable(platform), qPrintable(m.captured(1)), qPrintable(m.captured(2)),
             qPrintable(m.captured(3)), qPrintable(m.captured(4)), qPrintable(m.captured(5)),
             qPrintable(m.captured(6)), qPrintable(m.captured(7)), qPrintable(m.captured(8)), qPrintable(m.captured(9)));
    }
};

void configurePanels()
{
    const bool logging = QSettings(settingsPath(), QSettings::IniFormat).value("diagnostics", true).toBool();
    for (const auto &panel : panels()) {
        auto *w = panel.widget.data();
        if (!w || (!panel.flags && !w->property("dockManagerActive").toBool())) continue;
        const bool trace = logging && panel.flags && !panel.platform.isEmpty();
        const QJsonArray args{panel.platform, bool(DOCK_LAB), panel.flags, panel.host, trace};
        const auto key = QJsonDocument(args).toJson(QJsonDocument::Compact);
        if (w->property("dockManagerConfig").toByteArray() == key) continue;
        const auto script = std::string("(") + playerScript + ")(..." + key.toStdString() + ");";
        auto *browser = static_cast<QCefWidget *>(w);
        w->setProperty("dockManagerPlatform", trace ? panel.platform : QString());
        if (trace) {
            if (!w->findChild<MediaLog *>()) new MediaLog(w);
            blog(LOG_INFO, "[obs-browser-dock-manager] %s event=configure flags=%d",
                 qPrintable(panel.platform), panel.flags);
        }
        // CEF 在主文件 OnLoadEnd 執行啟動腳本，已開啟的頁面另套用一次。
        browser->setStartupScript(panel.startup.toStdString() + (panel.flags ? script : ""));
        browser->executeJavaScript(script);
        w->setProperty("dockManagerConfig", key);
        w->setProperty("dockManagerActive", bool(panel.flags));
    }
}

void resetPlayers()
{
    // 只清除本頁的紀錄，等平台下一次 playing，不操作正在播放的預告片。
    for (const auto &panel : panels()) {
        if (!panel.flags || !panel.widget) continue;
        static_cast<QCefWidget *>(panel.widget.data())->executeJavaScript(
            "window.__obsDockManager?.reset?.();");
    }
}

class DockEvents final : public QObject {
    bool pending = false;
public:
    explicit DockEvents(QMainWindow *main) : QObject(main) { main->installEventFilter(this); }
    void schedule()
    {
        if (pending) return;
        pending = true;
        QMetaObject::invokeMethod(this, [this] {
            pending = false;
            configurePanels();
        }, Qt::QueuedConnection);
    }
    bool eventFilter(QObject *, QEvent *event) override
    {
        if (event->type() == QEvent::ChildAdded &&
            static_cast<QChildEvent *>(event)->child()->inherits("BrowserDock"))
            schedule();
        return false;
    }
};

void showSettings(void *)
{
    QDialog dialog(mainWindow());
    dialog.setWindowTitle("瀏覽器面板管理");
    dialog.resize(540, 390);
    auto *layout = new QVBoxLayout(&dialog);
    auto *hint = new QLabel("僅管理自訂瀏覽器面板。取消最低畫質後，播放器會保留目前的解析度。");
    hint->setWordWrap(true);
    layout->addWidget(hint);
    auto *scroll = new QScrollArea;
    auto *content = new QWidget;
    auto *grid = new QGridLayout(content);
    grid->addWidget(new QLabel("面板"), 0, 0);
    grid->addWidget(new QLabel("自動靜音"), 0, 1);
    grid->addWidget(new QLabel("最低畫質"), 0, 2);
    grid->setColumnStretch(0, 1);
    struct Row { Panel panel; QCheckBox *mute; QCheckBox *lowest; };
    QList<Row> rows;
    for (const auto &p : panels()) {
        int n = int(rows.size()) + 1;
        auto *label = new QLabel;
        label->setTextFormat(Qt::PlainText);
        label->setText(p.title);
        label->setToolTip(p.host);
        grid->addWidget(label, n, 0);
        auto *mute = new QCheckBox;
        auto *lowest = new QCheckBox;
        mute->setChecked(p.flags & Mute);
        lowest->setChecked(p.flags & Lowest);
        mute->setAccessibleName(p.title + " 自動靜音");
        lowest->setAccessibleName(p.title + " 最低畫質");
        lowest->setEnabled(!p.platform.isEmpty());
        if (p.platform.isEmpty()) lowest->setToolTip("只支援 Twitch、YouTube 和 KICK 的主站播放器");
        grid->addWidget(mute, n, 1, Qt::AlignCenter);
        grid->addWidget(lowest, n, 2, Qt::AlignCenter);
        rows.append(Row{p, mute, lowest});
    }
    if (rows.isEmpty()) grid->addWidget(new QLabel("尚未找到可管理的自訂面板。"), 1, 0, 1, 3);
    grid->setRowStretch(grid->rowCount(), 1);
    scroll->setWidget(content);
    scroll->setWidgetResizable(true);
    layout->addWidget(scroll);
    auto *diagnostics = new QCheckBox("將監看面板的播放器事件寫入 OBS 日誌");
    diagnostics->setChecked(QSettings(settingsPath(), QSettings::IniFormat).value("diagnostics", true).toBool());
    layout->addWidget(diagnostics);
    auto *buttons = new QDialogButtonBox(QDialogButtonBox::Ok | QDialogButtonBox::Cancel | QDialogButtonBox::Apply);
    layout->addWidget(buttons);
    auto save = [&] {
        QSettings prefs(settingsPath(), QSettings::IniFormat);
        prefs.setValue("diagnostics", diagnostics->isChecked());
        for (const auto &row : rows) {
            int flags = (row.mute->isChecked() ? Mute : 0) | (row.lowest->isChecked() ? Lowest : 0);
            prefs.setValue(row.panel.id + "/" + row.panel.host, flags);
        }
        prefs.sync();
        if (prefs.status() != QSettings::NoError) {
            QMessageBox::warning(&dialog, "儲存失敗", "無法寫入面板設定，請檢查外掛設定目錄。");
            return false;
        }
        configurePanels();
        return true;
    };
    QObject::connect(buttons->button(QDialogButtonBox::Apply), &QPushButton::clicked, &dialog, save);
    QObject::connect(buttons, &QDialogButtonBox::accepted, &dialog, [&] { if (save()) dialog.accept(); });
    QObject::connect(buttons, &QDialogButtonBox::rejected, &dialog, &QDialog::reject);
#if DOCK_LAB
    if (qEnvironmentVariableIsSet("DOCK_TEST_SETTINGS")) {
        QTimer::singleShot(100, &dialog, [&] {
            for (const auto &row : rows) {
                if (row.panel.title != "Control") continue;
                row.mute->setChecked(true);
                buttons->button(QDialogButtonBox::Apply)->click();
                row.mute->setChecked(false);
                blog(LOG_INFO, "[obs-browser-dock-manager] 測試面板數 %d，對照組畫質選項 %d",
                     int(rows.size()), row.lowest->isEnabled());
            }
            buttons->button(QDialogButtonBox::Cancel)->click();
        });
    }
#endif
    dialog.exec();
}

void eventHandler(obs_frontend_event event, void *)
{
    if (event == OBS_FRONTEND_EVENT_FINISHED_LOADING && !controller) {
        controller = new DockEvents(mainWindow());
        configurePanels();
#if DOCK_LAB
        if (qEnvironmentVariableIsSet("DOCK_TEST_STREAM"))
            QTimer::singleShot(13000, controller, [] {
                eventHandler(OBS_FRONTEND_EVENT_STREAMING_STARTED, nullptr);
            });
        if (qEnvironmentVariableIsSet("DOCK_TEST_SETTINGS"))
            QTimer::singleShot(16000, controller, [] { showSettings(nullptr); });
        if (qEnvironmentVariableIsSet("DOCK_TEST_AUTOCLOSE"))
            QTimer::singleShot(22000, controller, [] { mainWindow()->close(); });
#endif
        blog(LOG_INFO, "[obs-browser-dock-manager] 已註冊面板事件");
    } else if (event == OBS_FRONTEND_EVENT_STREAMING_STARTED && controller) {
        QMetaObject::invokeMethod(controller, resetPlayers, Qt::QueuedConnection);
    } else if (event == OBS_FRONTEND_EVENT_PROFILE_CHANGED && controller) {
        static_cast<DockEvents *>(controller.data())->schedule();
    } else if (event == OBS_FRONTEND_EVENT_EXIT) {
        delete controller.data();
    }
}
}

bool obs_module_load()
{
    if (QString::fromUtf8(obs_get_version_string()).section('-', 0, 0) != "33.0.3" ||
        QString::fromLatin1(qVersion()) != "6.11.1") {
        blog(LOG_WARNING, "[obs-browser-dock-manager] 未驗證的 OBS 或 Qt 版本，略過載入");
        return false;
    }
    obs_frontend_add_tools_menu_item("瀏覽器面板管理", showSettings, nullptr);
    obs_frontend_add_event_callback(eventHandler, nullptr);
    return true;
}

void obs_module_unload()
{
    obs_frontend_remove_event_callback(eventHandler, nullptr);
    delete controller.data();
}

#include "plugin.moc"
