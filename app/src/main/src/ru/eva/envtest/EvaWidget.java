package ru.eva.envtest;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

/** No polling, conversation previews or private data in the host launcher. */
public final class EvaWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        RemoteViews views = new RemoteViews(context.getPackageName(),
            EvaDestinations.resource(context, "layout", "eva_widget"));
        String[] keys = {"chat", "notes", "tasks", "actions"};
        for (int i = 0; i < keys.length; i++) {
            int id = EvaDestinations.resource(context, "id", "eva_" + keys[i]);
            views.setOnClickPendingIntent(id, EvaDestinations.pending(context, keys[i], 410 + i));
        }
        manager.updateAppWidget(ids, views);
    }
}
