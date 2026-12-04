package com.example.hesabketab;

import android.content.Intent;
import android.os.Bundle;
import android.database.Cursor;
import android.graphics.Color;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class ReportsActivity extends BaseActivity {
    private DatabaseHelper db;
    private TextView reportText;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        db = new DatabaseHelper(this);
        boolean balanceScreen = getIntent().getBooleanExtra("show_balance", false);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(18, 18, 18, 18);
        root.setBackgroundColor(Color.rgb(255, 243, 224));

        TextView title = new TextView(this);
        title.setText("گزارش مالی روزانه و ماهانه");
        title.setTextSize(21);
        title.setTextColor(Color.rgb(230, 81, 0));
        if (!balanceScreen) root.addView(title);

        Button daily = new Button(this);
        daily.setText("گزارش امروز");
        if (!balanceScreen) root.addView(daily);
        Button monthly = new Button(this);
        monthly.setText("گزارش ماه جاری");
        if (!balanceScreen) root.addView(monthly);
        Button audit = new Button(this);
        audit.setText("تاریخچه تغییرات");
        if (!balanceScreen) root.addView(audit);
        Button pending = new Button(this);
        pending.setText("حواله‌های پرداخت‌نشده");
        if (!balanceScreen) root.addView(pending);
        Button profitLoss = new Button(this);
        profitLoss.setText("سود و زیان");
        if (!balanceScreen) root.addView(profitLoss);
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
        audit.setOnClickListener(v -> showAuditHistory());
        pending.setOnClickListener(v -> startActivity(new Intent(this, PendingRemittancesActivity.class)));
        profitLoss.setOnClickListener(v -> showProfitLossScreen());
        if (balanceScreen) {
            showBalance();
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
        StringBuilder out = new StringBuilder(heading).append("\n\nخلاصه مجموع معاملات:\n");
        if (totals.isEmpty()) out.append("در این مدت معامله‌ای ثبت نشده است.\n");
        else for (Map.Entry<String, Double> entry : totals.entrySet()) {
            out.append(entry.getKey()).append(": ")
                    .append(String.format(Locale.US, "%,.2f", entry.getValue())).append("\n");
        }
        out.append("\nجزئیات معاملات:\n--------------------\n");
        try (Cursor c = db.getFinancialReport(pattern)) {
            if (!c.moveToFirst()) out.append("جزئیاتی موجود نیست.\n");
            else do {
                out.append("نوع: ").append(c.getString(c.getColumnIndexOrThrow("category")))
                        .append("\nمبلغ: ")
                        .append(String.format(Locale.US, "%,.2f", c.getDouble(c.getColumnIndexOrThrow("amount"))))
                        .append(" ").append(c.getString(c.getColumnIndexOrThrow("currency_code")))
                        .append("\nتاریخ: ").append(c.getString(c.getColumnIndexOrThrow("date")))
                        .append("\n--------------------\n");
            } while (c.moveToNext());
        }
        reportText.setText(out.toString());
    }

    private void showAuditHistory() {
        StringBuilder out = new StringBuilder("تاریخچه ثبت، ویرایش و حذف\n\n");
        int count = 0;
        try (Cursor c = db.getAuditLogs(500)) {
            while (c.moveToNext()) {
                count++;
                String table = c.getString(c.getColumnIndexOrThrow("table_name"));
                String label;
                if ("customers".equals(table)) label = "مشتری";
                else if ("brokers".equals(table)) label = "صراف";
                else if ("payments".equals(table)) label = "دریافت / پرداخت";
                else if ("remittances".equals(table)) label = "حواله";
                else if ("exchange_transactions".equals(table)) label = "خرید و فروش ارز";
                else label = table;
                out.append("بخش: ").append(label)
                        .append("\nعملیات: ").append(c.getString(c.getColumnIndexOrThrow("operation")))
                        .append("\nشماره رکورد: ").append(c.getString(c.getColumnIndexOrThrow("record_id")))
                        .append("\nجزئیات: ").append(c.getString(c.getColumnIndexOrThrow("details")))
                        .append("\nزمان: ").append(c.getString(c.getColumnIndexOrThrow("created_at")))
                        .append("\n--------------------\n");
            }
        }
        if (count == 0) out.append("هنوز تغییری ثبت نشده است. تغییرات جدید از این نسخه به بعد ثبت می‌شوند.");
        else out.insert(0, "تعداد رویدادها: " + count + " (آخرین ۵۰۰ مورد)\n\n");
        reportText.setText(out.toString());
    }

    private void showPendingRemittances() {
        StringBuilder out = new StringBuilder("حواله‌های پرداخت‌نشده\n\n");
        int count = 0;
        try (Cursor c = db.getReadableDatabase().rawQuery(
                "SELECT tracking_number,direction,sender_name,receiver_name,amount,currency_code,date " +
                "FROM remittances WHERE status='PENDING' ORDER BY date ASC,id ASC", null)) {
            while (c.moveToNext()) {
                count++;
                String direction = "INCOMING".equals(c.getString(1)) ? "دریافتی" : "ارسالی";
                out.append("نمبر حواله: ").append(c.getString(0))
                        .append("\nنوع: حواله ").append(direction)
                        .append("\nفرستنده: ").append(c.getString(2))
                        .append("\nگیرنده: ").append(c.getString(3))
                        .append("\nمبلغ: ").append(String.format(Locale.US, "%,.2f", c.getDouble(4)))
                        .append(" ").append(c.getString(5))
                        .append("\nتاریخ: ").append(c.getString(6))
                        .append("\nوضعیت: پرداخت‌نشده\n--------------------\n");
            }
        }
        if (count == 0) out.append("هیچ حواله پرداخت‌نشده‌ای وجود ندارد.");
        else out.insert(0, "تعداد حواله‌های پرداخت‌نشده: " + count + "\n\n");
        reportText.setText(out.toString());
    }

    private void showBalance() {
        String[] currencies = {"AFN", "USD", "PKR", "IRR", "SAR", "TRY"};
        StringBuilder out = new StringBuilder("بیلانس عمومی حساب\n\n");
        appendBalanceSection(out, "پول نقد", currencies, 0);
        appendBalanceSection(out, "طلب از صرافی‌ها", currencies, 1);
        appendBalanceSection(out, "بدهی به صرافی‌ها", currencies, 2);
        appendBalanceSection(out, "طلب از مشتریان", currencies, 3);
        appendBalanceSection(out, "بدهی به مشتریان", currencies, 4);
        out.append("\nیادداشت: پول نقد از دریافت و پرداخت‌ها، خریدوفروش ارز و کارمزد حواله‌ها محاسبه شده است. اصل حواله‌ها در حساب طلب و بدهی صراف‌ها و مشتریان حساب می‌شود.");
        reportText.setText(out.toString());
    }

    private void appendBalanceSection(StringBuilder out, String title,
                                      String[] currencies, int type) {
        out.append(title).append(":\n");
        boolean found = false;
        for (String currency : currencies) {
            double value;
            if (type == 0) {
                value = db.getCashBalance(currency);
            } else if (type == 1 || type == 2) {
                double balance = db.getTotalBrokerBalance(currency);
                value = type == 1 ? Math.max(0, balance) : Math.max(0, -balance);
            } else {
                double balance = db.getTotalCustomerBalance(currency);
                value = type == 3 ? Math.max(0, -balance) : Math.max(0, balance);
            }
            if (Math.abs(value) < 0.000001) continue;
            found = true;
            out.append("  ").append(currency).append(": ")
                    .append(String.format(Locale.US, "%,.2f", value)).append("\n");
        }
        if (!found) out.append("  0 (تسویه)\n");
        out.append("\n");
    }

    private void showProfitLossScreen() {
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()) + "%";
        String month = new SimpleDateFormat("yyyy-MM", Locale.US).format(new Date()) + "%";
        StringBuilder out = new StringBuilder("گزارش سود و زیان\n\n");
        out.append("========== سود و زیان روزانه ==========\n");
        appendProfitLoss(out, today);
        out.append("\n\n========== سود و زیان خرید و فروش ارز (روزانه) ==========\n");
        appendExchangeTradingProfitLoss(out, today);
        out.append("\n\n========== سود و زیان ماهانه ==========\n");
        appendProfitLoss(out, month);
        out.append("\n\n========== سود و زیان خرید و فروش ارز (ماهانه) ==========\n");
        appendExchangeTradingProfitLoss(out, month);
        reportText.setText(out.toString());
    }

    // محاسبه بهای تمام‌شده میانگین موزون بر اساس تمام معاملات قبلی هر ارز.
    // BUY موجودی ارز را زیاد می‌کند و SELL موجودی را کم کرده و سود/زیان را محقق می‌سازد.
    private void appendExchangeTradingProfitLoss(StringBuilder out, String pattern) {
        class Inventory {
            double quantity;
            double costAfn;
        }
        Map<String, Inventory> stock = new HashMap<>();
        Map<String, Double> profits = new LinkedHashMap<>();
        Map<String, Double> uncosted = new LinkedHashMap<>();
        try (Cursor c = db.getReadableDatabase().rawQuery(
                "SELECT direction,currency_code,foreign_amount,exchange_rate,afn_amount,date " +
                "FROM exchange_transactions ORDER BY date ASC,id ASC", null)) {
            while (c.moveToNext()) {
                String direction = c.getString(0);
                String currency = c.getString(1);
                double quantity = c.getDouble(2);
                double afn = c.getDouble(4);
                String date = c.getString(5);
                Inventory inv = stock.get(currency);
                if (inv == null) {
                    inv = new Inventory();
                    stock.put(currency, inv);
                }
                if ("BUY".equals(direction)) {
                    inv.quantity += quantity;
                    inv.costAfn += afn;
                } else if ("SELL".equals(direction)) {
                    double averageCost = inv.quantity > 0.0000001
                            ? inv.costAfn / inv.quantity : 0;
                    double covered = Math.min(quantity, Math.max(0, inv.quantity));
                    double realized = (covered > 0 ? (afn * (covered / quantity)) - (averageCost * covered) : 0);
                    if (date != null && date.startsWith(pattern.replace("%", ""))) {
                        profits.put(currency, profits.containsKey(currency)
                                ? profits.get(currency) + realized : realized);
                        double missing = quantity - covered;
                        if (missing > 0.0000001) {
                            uncosted.put(currency, uncosted.containsKey(currency)
                                    ? uncosted.get(currency) + missing : missing);
                        }
                    }
                    inv.quantity -= covered;
                    inv.costAfn -= averageCost * covered;
                    if (inv.quantity < 0.0000001) {
                        inv.quantity = 0;
                        inv.costAfn = 0;
                    }
                }
            }
        }
        if (profits.isEmpty() && uncosted.isEmpty()) {
            out.append("در این مدت خرید یا فروش ارز ثبت نشده است.\n");
            return;
        }
        for (Map.Entry<String, Double> e : profits.entrySet()) {
            double value = e.getValue();
            out.append(e.getKey()).append(": ")
                    .append(value >= 0 ? "سود تحقق‌یافته " : "زیان تحقق‌یافته ")
                    .append(String.format(Locale.US, "%,.2f AFN", Math.abs(value)))
                    .append("\n");
        }
        for (Map.Entry<String, Double> e : uncosted.entrySet()) {
            out.append("هشدار ").append(e.getKey()).append(": فروش ")
                    .append(String.format(Locale.US, "%,.2f", e.getValue()))
                    .append(" واحد بدون موجودی/بهای تمام‌شده کافی؛ این قسمت در سود محاسبه نشده است.\n");
        }
        out.append("روش محاسبه: میانگین موزون بهای تمام‌شده ارز بر اساس معاملات ثبت‌شده از ابتدا.\n");
    }

    private void appendProfitLoss(StringBuilder out, String pattern) {
        boolean found = false;
        try (Cursor c = db.getProfitLossReport(pattern)) {
            while (c.moveToNext()) {
                found = true;
                String currency = c.getString(c.getColumnIndexOrThrow("currency_code"));
                double income = c.getDouble(c.getColumnIndexOrThrow("income"));
                double expense = c.getDouble(c.getColumnIndexOrThrow("expense"));
                double net = c.getDouble(c.getColumnIndexOrThrow("net"));
                out.append("ارز: ").append(currency)
                        .append("\nدرآمد ثبت‌شده: ").append(String.format(Locale.US, "%,.2f", income))
                        .append("\nمصارف ثبت‌شده: ").append(String.format(Locale.US, "%,.2f", expense))
                        .append("\n").append(net >= 0 ? "سود خالص ثبت‌شده: " : "زیان خالص ثبت‌شده: ")
                        .append(String.format(Locale.US, "%,.2f", Math.abs(net)))
                        .append("\n--------------------\n");
            }
        }
        if (!found) {
            out.append("برای این مدت درآمد، مصرف یا کارمزد حواله ثبت نشده است.\n");
        }
        out.append("\nتوجه: این بخش فقط دریافت و پرداخت‌های عمومی و کارمزد حواله را نشان می‌دهد. سود و زیان خریدوفروش ارز در بخش جداگانه بر اساس میانگین موزون بهای تمام‌شده محاسبه شده است.");
    }

    @Override protected void onDestroy() {
        if (db != null) db.close();
        super.onDestroy();
    }
}
