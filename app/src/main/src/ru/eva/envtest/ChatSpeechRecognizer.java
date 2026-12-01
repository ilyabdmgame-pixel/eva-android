package ru.eva.envtest;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.provider.Settings;
import android.speech.RecognitionService;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

/** Open the user's speech engine directly when Android points dictation back at Eva. */
public final class ChatSpeechRecognizer {
    private ChatSpeechRecognizer() {}

    public static SpeechRecognizer create(Context context) {
        String setting = Settings.Secure.getString(context.getContentResolver(), "voice_recognition_service");
        ComponentName selected = setting == null ? null : ComponentName.unflattenFromString(setting);
        if (selected == null || selected.getPackageName().equals(context.getPackageName())) {
            PackageManager pm = context.getPackageManager();
            ResolveInfo activity = pm.resolveActivity(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH),
                    PackageManager.MATCH_DEFAULT_ONLY);
            if (activity != null && activity.activityInfo != null) {
                String engine = activity.activityInfo.packageName;
                Intent lookup = new Intent(RecognitionService.SERVICE_INTERFACE).setPackage(engine);
                ResolveInfo service = pm.resolveService(lookup, 0);
                if (!engine.equals(context.getPackageName()) && service != null &&
                        service.serviceInfo != null && service.serviceInfo.exported &&
                        engine.equals(service.serviceInfo.packageName)) {
                    return SpeechRecognizer.createSpeechRecognizer(context,
                            new ComponentName(engine, service.serviceInfo.name));
                }
            }
        }
        return SpeechRecognizer.createSpeechRecognizer(context);
    }
}
