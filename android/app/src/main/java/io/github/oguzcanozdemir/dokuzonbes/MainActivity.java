package io.github.oguzcanozdemir.dokuzonbes;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Eski WebView'de oyun boş ekranda kalırdı; onun yerine güncelleme linki gösterilir
        if (!getBridge().isMinimumWebViewInstalled()) getBridge().getWebView().loadUrl("file:///android_asset/guncelle.html");
    }
}
