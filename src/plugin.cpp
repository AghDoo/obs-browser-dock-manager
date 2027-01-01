#include <browser-panel.hpp>
#include <obs-frontend-api.h>
#include <QMainWindow>
#include <QDockWidget>
#include <QTimer>
#include <QPointer>
#include "script.hpp"

OBS_DECLARE_MODULE()
static QPointer<QTimer> timer;

static void scan()
{
    auto *main = static_cast<QMainWindow *>(obs_frontend_get_main_window());
    if (!main) return;
    for (auto *dock : main->findChildren<QDockWidget *>()) {
        if (!dock->inherits("BrowserDock") || dock->property("uuid").toString().isEmpty()) continue;
        auto *w = dock->widget();
        if (!w || !w->inherits("QCefWidget")) continue;
        auto title = dock->windowTitle();
        if (title != "Twitch" && title != "YouTube" && title != "KICK") continue;
#if DOCK_LAB
        if (!dock->isVisible()) dock->show();
        blog(LOG_INFO, "[dock-manager] %s %s", qPrintable(title), w->metaObject()->className());
#endif
        const auto script = std::string("(") + playerScript + ")(\"" +
                            title.toStdString() + "\"," + (DOCK_LAB ? "true" : "false") + ");";
        static_cast<QCefWidget *>(w)->executeJavaScript(script);
    }
}

static void eventHandler(obs_frontend_event event, void *)
{
    if (event == OBS_FRONTEND_EVENT_FINISHED_LOADING && !timer) {
        timer = new QTimer(static_cast<QMainWindow *>(obs_frontend_get_main_window()));
        QObject::connect(timer, &QTimer::timeout, scan);
        timer->start(1000);
#if DOCK_LAB
        if (qEnvironmentVariableIsSet("DOCK_TEST_AUTOCLOSE"))
            QTimer::singleShot(22000, timer, [] {
                static_cast<QMainWindow *>(obs_frontend_get_main_window())->close();
            });
#endif
        blog(LOG_INFO, "[dock-manager] 啟動面板檢查");
    } else if (event == OBS_FRONTEND_EVENT_EXIT && timer) {
        timer->stop();
    }
}

bool obs_module_load()
{
    if (QString::fromUtf8(obs_get_version_string()).section('-', 0, 0) != "33.0.3" ||
        QString::fromLatin1(qVersion()) != "6.11.1") {
        blog(LOG_WARNING, "[dock-manager] 未驗證的 OBS 或 Qt 版本，略過載入");
        return false;
    }
    obs_frontend_add_event_callback(eventHandler, nullptr);
    return true;
}

void obs_module_unload()
{
    obs_frontend_remove_event_callback(eventHandler, nullptr);
    delete timer.data();
}
