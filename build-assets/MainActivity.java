package com.wawa.cyclebuddy.recovery;

import android.content.res.Configuration;
import android.os.Bundle;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PetalRemindersPlugin.class);
        registerPlugin(PetalBackupPlugin.class);
        super.onCreate(savedInstanceState);
    }

    // Fixed-scale illustrated plates have text bound to artwork. Stop WebView's
    // second text-only scale from separating these labels from their touch targets.
    // Keep Android's device-level display zoom and other accessibility settings.
    private void alignTextWithArtwork() {
        Bridge bridge = getBridge();
        if (bridge == null) return;
        WebView webView = bridge.getWebView();
        if (webView != null && webView.getSettings().getTextZoom() != 100) {
            webView.getSettings().setTextZoom(100);
        }
    }

    @Override
    protected void load() {
        super.load();
        alignTextWithArtwork();
    }

    @Override
    public void onResume() {
        super.onResume();
        alignTextWithArtwork();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        alignTextWithArtwork();
    }
}
