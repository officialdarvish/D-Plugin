package io.github.officialdarvish.dplugin.ikev2;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Ikev2VpnProfile;
import android.net.VpnManager;
import android.net.VpnProfileState;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

// Android owns the IKE session, consent dialog and provisioned credentials.
// No service running in the background and no browser or desktop data sharing.
public final class MainActivity extends Activity {
    private static final int CONSENT = 18;
    private VpnManager vpn;
    private TextView status;
    private LinearLayout form;
    private EditText server, identity, user, password;
    private boolean fa, awaiting;

    private String t(String en, String persian) { return fa ? persian : en; }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private TextView text(String value, int size, int color) {
        TextView v = new TextView(this);
        v.setText(value);
        v.setTextSize(size);
        v.setTextColor(color);
        v.setPadding(0, dp(8), 0, dp(9));
        form.addView(v);
        return v;
    }
    private EditText field(String label, boolean secret) {
        EditText v = new EditText(this);
        v.setHint(label);
        v.setSingleLine(true);
        v.setSaveEnabled(false);
        v.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        v.setInputType(InputType.TYPE_CLASS_TEXT | (secret
            ? InputType.TYPE_TEXT_VARIATION_PASSWORD : InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS));
        v.setMinHeight(dp(54));
        v.setTextSize(16);
        form.addView(v);
        return v;
    }
    private void button(String label, Runnable action) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setOnClickListener(v -> {
            if (awaiting) return;
            try { action.run(); } catch (RuntimeException e) { failed(); }
        });
        form.addView(b);
    }
    private void failed() {
        awaiting = false;
        status.setText(t("Operation failed. Check the profile, VPN permission and device policy.",
            "عملیات ناموفق بود. تنظیمات، مجوز VPN و محدودیت‌های دستگاه را بررسی کنید."));
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        fa = "fa".equals(getResources().getConfiguration().getLocales().get(0).getLanguage());
        awaiting = state != null && state.getBoolean("awaiting");
        ScrollView root = new ScrollView(this);
        root.setBackgroundColor(0xff0f1b23);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
            return insets;
        });
        form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(dp(22), dp(18), dp(22), dp(28));
        root.addView(form);
        setContentView(root);
        text("D Plugin   /   IKEv2 · IPsec", 23, 0xffb0c4e8);
        vpn = getSystemService(VpnManager.class);
        if (vpn == null || !getPackageManager().hasSystemFeature(PackageManager.FEATURE_IPSEC_TUNNELS)) {
            text(t("IPsec tunnels unavailable on this device.", "این دستگاه از تونل IPsec پشتیبانی نمی‌کند."), 16, 0xffffb1ae);
            return;
        }
        text(t("Android manages this device VPN. Saving replaces this app’s profile. Use a server with a trusted certificate.",
            "این VPN دستگاه را اندروید مدیریت می‌کند. ذخیره، پروفایل قبلی این برنامه را جایگزین می‌کند. از سروری با گواهی معتبر استفاده کنید."), 15, 0xffcbd9ee);
        server = field(t("Server hostname", "دامنهٔ سرور"), false);
        identity = field(t("IKE identity", "شناسهٔ IKE"), false);
        user = field(t("Username", "نام کاربری"), false);
        password = field(t("Password", "گذرواژه"), true);
        button(t("Save and connect", "ذخیره و اتصال"), this::provision);
        status = text("", 15, 0xff99ddff);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        button(t("Use saved profile", "اتصال با پروفایل ذخیره‌شده"), this::start);
        button(t("Check status", "بررسی وضعیت"), this::check);
        button(t("Disconnect", "قطع اتصال"), () -> {
            vpn.stopProvisionedVpnProfile();
            status.setText(t("Stop requested.", "درخواست قطع ثبت شد."));
        });
        button(t("Delete profile", "حذف پروفایل"), () ->
            new AlertDialog.Builder(this).setMessage(t("Delete the Android VPN profile?", "پروفایل VPN از اندروید حذف شود؟"))
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(android.R.string.ok, (d, w) -> {
                    try {
                        vpn.deleteProvisionedVpnProfile();
                        password.getText().clear();
                        status.setText(t("Profile deleted.", "پروفایل حذف شد."));
                    } catch (RuntimeException e) { failed(); }
                }).show());
        if (!awaiting) check();
    }
    private void provision() {
        String host = server.getText().toString().trim();
        String id = identity.getText().toString().trim();
        String name = user.getText().toString().trim();
        if (host.isEmpty() || host.contains("/") || host.contains("@") || id.isEmpty()
                || name.isEmpty() || password.length() == 0) {
            status.setText(t("Complete all fields using a server hostname.", "همهٔ فیلدها و دامنهٔ سرور را وارد کنید."));
            return;
        }
        try {
            Ikev2VpnProfile profile = new Ikev2VpnProfile.Builder(host, id)
                .setAuthUsernamePassword(name, password.getText().toString(), null).build();
            Intent request = vpn.provisionVpnProfile(profile);
            if (request == null) start();
            else {
                awaiting = true;
                startActivityForResult(request, CONSENT);
            }
        } finally { password.getText().clear(); }
    }
    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putBoolean("awaiting", awaiting);
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != CONSENT || !awaiting || status == null) return;
        awaiting = false;
        if (result != RESULT_OK) {
            status.setText(t("Permission declined. Profile not started.", "اجازه داده نشد. اتصال شروع نشد."));
            return;
        }
        try { start(); } catch (RuntimeException e) { failed(); }
    }
    @SuppressWarnings("deprecation")
    private void start() {
        if (Build.VERSION.SDK_INT >= 33) vpn.startProvisionedVpnProfileSession();
        else vpn.startProvisionedVpnProfile();
        status.setText(t("Start requested. Check status to confirm.", "درخواست اتصال ثبت شد. وضعیت را بررسی کنید."));
    }
    private void check() {
        if (Build.VERSION.SDK_INT < 33) {
            status.setText(t("Check the VPN in Android network settings.", "وضعیت را در تنظیمات VPN اندروید ببینید."));
            return;
        }
        try {
            VpnProfileState state = vpn.getProvisionedVpnProfileState();
            int v = state == null ? -1 : state.getState();
            if (v == VpnProfileState.STATE_CONNECTED) status.setText(t("Connected", "متصل"));
            else if (v == VpnProfileState.STATE_CONNECTING) status.setText(t("Connecting…", "در حال اتصال…"));
            else if (v == VpnProfileState.STATE_FAILED) failed();
            else status.setText(t("Disconnected", "قطع"));
        } catch (RuntimeException e) { failed(); }
    }
}
