package com.example.hesabketab;

import android.app.Activity;
import android.os.Bundle;
import android.database.Cursor;
import android.graphics.Color;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

public class ReportsActivity extends Activity {
    private DatabaseHelper db;
    private TextView reportText;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        db = new DatabaseHelper(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(18, 18, 18, 18);
        root.setBackgroundColor(Color.rgb(255, 243, 224));

        TextView title = new TextView(this);
        title.setText("گزارش مالی روزانه و ماهانه");
        title.setTextSize(21);
        title.setTextColor(Color.rgb(230, 81, 0));
        root.addView(title);

        Button daily = new Button(this);
        daily.setText("گزارش امروز");
        root.addView(daily);
        Button monthly = new Button(this);
        monthly.setText("گزارش ماه جاری");
        root.addView(monthly);
        Button profitLoss = new Button(this);
        profitLoss.setText("گزارش سود و زیان");
        root.addView(profitLoss);

        reportText = new TextView(this);
        reportText.setTextSize(16);
        reportText.setTextColor(Color.BLACK);
        reportText.setPadding(8, 18, 8, 18);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(reportText);
        root.addView(scroll, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);

        daily.setOnClickListener(v -> showReport(
                new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()) + "%", "گزارش امروز"));
        monthly.setOnClickListener(v -> showReport(
                new SimpleDateFormat("yyyy-MM", Locale.US).format(new Date()) + "%", "گزارش ماه جاری"));
        profitLoss.setOnClickListener(v -> showProfitLoss(
                new SimpleDateFormat("yyyy-MM", Locale.US).format(new Date()) + "%",
                "سود و زیان ماه جاری"));
        if (getIntent().getBooleanExtra("show_profit_loss", false)) {
            profitLoss.performClick();
        } else {
            daily.performClick();
        }
    }

    private void showReport(String pattern, String heading) {
        Map<String, Double> totals = new LinkedHashMap<>();
        try (Cursor c = db.getFinancialReport(pattern)) {
            while (c.moveToNext()) {
                String category = c.getString(c.getColumnIndexOrThrow("category"));
                String currency = c.getString(c.getColumnIndexOrThrow("currency_code"));
                double amount = c.getDouble(c.getColumnIndexOrThrow("amount"));
                String key = category + " - " + currency;
                totals.put(key, totals.containsKey(key) ? totals.get(key) + amount : amount);
            }
        }
        StringBuilder out = new StringBuilder(heading).append("\n\n");
        if (totals.isEmpty()) {
            out.append("در این مدت هیچ دریافت، پرداخت، خرید و فروش ارز یا حواله ثبت نشده است.");
        } else {
            for (Map.Entry<String, Double> entry : totals.entrySet()) {
                out.append(entry.getKey()).append(": ")
                        .append(String.format(Locale.US, "%,.2f", entry.getValue()))
                        .append("\n");
            }
        }
        reportText.setText(out.toString());
    }

    private void showProfitLoss(String pattern, String heading) {
        StringBuilder out = new StringBuilder(heading).append("\n\n");
        double totalNet = 0;
        boolean found = false;
        try (Cursor c = db.getProfitLossReport(pattern)) {
            while (c.moveToNext()) {
                found = true;
                String currency = c.getString(c.getColumnIndexOrThrow("currency_code"));
                double income = c.getDouble(c.getColumnIndexOrThrow("income"));
                double expense = c.getDouble(c.getColumnIndexOrThrow("expense"));
                double net = c.getDouble(c.getColumnIndexOrThrow("net"));
                totalNet += net;
                out.append("ارز: ").append(currency)
                        .append("\nدرآمد ثبت‌شده: ").append(String.format(Locale.US, "%,.2f", income))
                        .append("\nمصارف ثبت‌شده: ").append(String.format(Locale.US, "%,.2f", expense))
                        .append("\\n").append(net >= 0 ? "سود خالص ثبت‌شده: " : "زیان خالص ثبت‌شده: ")
                        .append(String.format(Locale.US, "%,.2f", Math.abs(net)))
                        .append("\n--------------------\n");
            }
        }
        if (!found) out.append("برای این ماه درآمد، مصرف یا کارمزد حواله ثبت نشده است.");
        out.append("\nتوجه: این گزارش بر اساس دریافت/پرداخت‌های عمومی و کارمزد حواله است. معاملات خریدوفروش ارز در آن سود/زیان واقعی ندارند، چون قیمت تمام‌شدهٔ ارز در برنامه ثبت نمی‌شود.");
        reportText.setText(out.toString());
    }

    @Override protected void onDestroy() {
        if (db != null) db.close();
        super.onDestroy();
    }
}
