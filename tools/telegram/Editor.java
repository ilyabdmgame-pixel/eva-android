package org.evaassistant.telegram;

import android.os.Bundle;
import android.util.Base64;
import android.view.accessibility.AccessibilityNodeInfo;
import com.android.uiautomator.core.UiObject;
import com.android.uiautomator.core.UiSelector;
import com.android.uiautomator.testrunner.UiAutomatorTestCase;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** A one-shot UI Automator command for the visible Telegram composer. */
public final class Editor extends UiAutomatorTestCase {
    private static final String PKG = "org.telegram.messenger";

    private static class Field extends UiObject {
        Field() { super(new UiSelector().packageName(PKG).className("android.widget.EditText")); }
        AccessibilityNodeInfo node() { return findAccessibilityNodeInfo(1500); }
    }

    private String param(String key) {
        return new String(Base64.decode(getParams().getString(key), Base64.URL_SAFE), StandardCharsets.UTF_8);
    }

    private static String value(CharSequence s) { return s == null ? "" : s.toString(); }

    private static void collect(AccessibilityNodeInfo node, List<AccessibilityNodeInfo> result) {
        if (node == null || !PKG.contentEquals(value(node.getPackageName()))) return;
        if (node.isVisibleToUser()) result.add(node);
        for (int i = 0; i < node.getChildCount(); i++) collect(node.getChild(i), result);
    }

    private static boolean named(AccessibilityNodeInfo node, String en, String ru) {
        String desc = value(node.getContentDescription());
        return en.equals(desc) || ru.equals(desc);
    }

    public void testApply() {
        String title = param("title"), body = param("body");
        boolean send = "send".equals(getParams().getString("mode"));
        AccessibilityNodeInfo field = new Field().node();
        assertNotNull("NO_FIELD", field);
        AccessibilityNodeInfo root = field, parent;
        while ((parent = root.getParent()) != null) root = parent;
        List<AccessibilityNodeInfo> nodes = new ArrayList<>();
        collect(root, nodes);
        int headers = 0, inputs = 0;
        boolean recorder = false;
        List<AccessibilityNodeInfo> buttons = new ArrayList<>();
        for (AccessibilityNodeInfo n : nodes) {
            if (n.isEditable()) inputs++;
            String description = value(n.getContentDescription()).toLowerCase(java.util.Locale.ROOT);
            if (description.contains("voice message") || description.contains("голосовое сообщение")
                    || description.contains("видеосообщение") || description.contains("video message")) recorder = true;
            if (named(n, "Back", "Назад") && n.getParent() != null) {
                List<AccessibilityNodeInfo> bar = new ArrayList<>();
                collect(n.getParent(), bar);
                for (AccessibilityNodeInfo h : bar)
                    if ("android.widget.TextView".contentEquals(value(h.getClassName()))
                            && title.equals(value(h.getText()))) headers++;
            }
            if (named(n, "Send", "Отправить") || named(n, "Send message", "Отправить сообщение"))
                if (n.isEnabled() && n.isClickable()) buttons.add(n);
            if (named(n,"Cancel editing","Отменить редактирование") || named(n,"Cancel reply","Отменить ответ"))
                fail("COMPOSER_MODE");
        }
        assertTrue("WRONG_CHAT", headers == 1 && inputs == 1 && field.isEditable() && field.isEnabled());
        String current = field.isShowingHintText() ? "" : value(field.getText());
        if (buttons.isEmpty() && recorder && ("Сообщение".equals(current) || "Message".equals(current))) current = "";
        if (send) {
            assertTrue("DRAFT_CHANGED", !body.isEmpty() && body.equals(current));
            assertTrue("NO_SEND", buttons.size() == 1);
            assertTrue("SEND_UNKNOWN", buttons.get(0).performAction(AccessibilityNodeInfo.ACTION_CLICK));
        } else {
            assertTrue("DRAFT_EXISTS", current.isEmpty() || current.equals(body));
            if (!current.equals(body)) {
                Bundle args = new Bundle();
                args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, body);
                assertTrue("EDIT_FAILED", field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args));
            }
        }
        System.out.println("EVA_TELEGRAM_OK");
    }
}
