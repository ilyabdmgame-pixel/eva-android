package ru.eva.envtest;

import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;
import android.util.Log;
import android.widget.Toast;

/** Stateless, user-added shortcut. Never starts voice input from the lock screen. */
public final class EvaQuickTile extends TileService {
    @Override public void onStartListening() {
        super.onStartListening();
        Tile tile = getQsTile();
        if (tile != null) {
            tile.setLabel("Ева");
            tile.setState(Tile.STATE_INACTIVE);
            tile.setContentDescription("Быстрые действия Евы");
            if (Build.VERSION.SDK_INT >= 29) tile.setSubtitle("Действия");
            tile.updateTile();
        }
    }

    @Override public void onClick() {
        super.onClick();
        if (isLocked()) unlockAndRun(this::openTray);
        else openTray();
    }

    @SuppressWarnings("deprecation")
    private void openTray() {
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startActivityAndCollapse(EvaDestinations.pending(this, "actions", 401));
            } else {
                startActivityAndCollapse(EvaDestinations.chat(this, "actions"));
            }
        } catch (RuntimeException unavailable) {
            Log.w("EvaQuickTile", "Could not open chat", unavailable);
            Toast.makeText(this, "Не удалось открыть Еву.", Toast.LENGTH_SHORT).show();
        }
    }
}
