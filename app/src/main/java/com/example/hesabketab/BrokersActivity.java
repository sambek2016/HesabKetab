package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.graphics.Color;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.*;
import android.database.Cursor;

import java.util.Locale;

public class BrokersActivity extends BaseActivity {

    private DatabaseHelper db;
    private LinearLayout listLayout;
    private boolean addFormOnly = false;
    private LinearLayout root;

    private final String[] currencies = {
            "USD", "AFN", "PKR", "IRR", "SAR", "TRY"
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        db = new DatabaseHelper(this);
        addFormOnly = getIntent().getBooleanExtra("add_form_only", false);

        ScrollView scroll = new ScrollView(this);

        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(16), dp(16), dp(16));
        root.setBackgroundColor(LIST_DARK);

        scroll.addView(root);
        setContentView(scroll);

        showBrokerList();
    }

    private int dp(int value) {
        return (int) (value * getResources()
                .getDisplayMetrics().density + 0.5f);
    }

    private TextView makeText(String value, int size) {
        TextView text = new TextView(this);
        text.setText(value);
        text.setTextSize(size);
        text.setTextColor(Color.WHITE);
        text.setPadding(0, dp(6), 0, dp(6));
        return text;
    }

    private void showBrokerList() {
        root.removeAllViews();

        TextView title = makeText("مدیریت صراف‌ها", 24);
        title.setGravity(Gravity.CENTER);
        title.setTextColor(Color.WHITE);
        root.addView(title);

        Button exportAllPdf = new Button(this);
        exportAllPdf.setText("PDF تمام حساب‌های صراف‌ها");
        root.addView(exportAllPdf);
        exportAllPdf.setOnClickListener(v -> {
            try { AccountPdfExporter.exportAll(this, db, "broker"); }
            catch (Exception e) { Toast.makeText(this, "ساخت PDF انجام نشد: " + e.getMessage(), Toast.LENGTH_LONG).show(); }
        });

        Button plusButton = new Button(this);
        plusButton.setText("+");
        plusButton.setTextSize(24);
        root.addView(plusButton);

        showAllBrokersBalance();

        EditText nameInput = new EditText(this);
        nameInput.setHint("نام صراف را وارد کنید");
        nameInput.setSingleLine(true);
        root.addView(nameInput);

        EditText phoneInput = new EditText(this);
        phoneInput.setHint("شماره تماس صراف");
        phoneInput.setSingleLine(true);
        phoneInput.setInputType(3);
        root.addView(phoneInput);

        EditText addressInput = new EditText(this);
        addressInput.setHint("آدرس صراف");
        addressInput.setSingleLine(true);
        root.addView(addressInput);

        Button addButton = new Button(this);
        addButton.setText("ثبت صراف");
        root.addView(addButton);
        nameInput.setVisibility(View.GONE);
        phoneInput.setVisibility(View.GONE);
        addressInput.setVisibility(View.GONE);
        addButton.setVisibility(View.GONE);
        plusButton.setOnClickListener(v -> startActivity(
                new Intent(this, BrokersActivity.class).putExtra("add_form_only", true)));

        addButton.setOnClickListener(v -> {
            String name = nameInput.getText().toString().trim();
            if (name.isEmpty()) {
                nameInput.setError("نام صراف را وارد کنید");
                return;
            }
            long result = db.addBroker(name, phoneInput.getText().toString(),
                    addressInput.getText().toString());
            if (result > 0) {
                Toast.makeText(this, "صراف ثبت شد", Toast.LENGTH_SHORT).show();
                if (addFormOnly) { finish(); return; }
                showBrokerList();
            } else {
                Toast.makeText(this, "ثبت صراف انجام نشد", Toast.LENGTH_SHORT).show();
            }
        });

        listLayout = new LinearLayout(this);
        listLayout.setOrientation(LinearLayout.VERTICAL);
        listLayout.setPadding(dp(4), dp(6), dp(4), dp(6));
        listLayout.setBackgroundColor(LIST_DARK);
        root.addView(listLayout);

        loadBrokers();
        if (addFormOnly) {
            exportAllPdf.setVisibility(View.GONE);
            plusButton.setVisibility(View.GONE);
            root.getChildAt(3).setVisibility(View.GONE);
            nameInput.setVisibility(View.VISIBLE);
            phoneInput.setVisibility(View.VISIBLE);
            addressInput.setVisibility(View.VISIBLE);
            addButton.setVisibility(View.VISIBLE);
            listLayout.setVisibility(View.GONE);
        }
    }

    private void showAllBrokersBalance() {
        double[] owedByMe = new double[currencies.length];
        double[] owedToMe = new double[currencies.length];

        try (Cursor cursor = db.getAllBrokers()) {
            if (cursor != null && cursor.moveToFirst()) {
                do {
                    long brokerId = cursor.getLong(
                            cursor.getColumnIndexOrThrow("id"));

                    for (int i = 0; i < currencies.length; i++) {
                        double balance = db.getBrokerBalance(
                                brokerId, currencies[i]);

                        if (balance < -0.000001) {
                            owedByMe[i] += Math.abs(balance);
                        } else if (balance > 0.000001) {
                            owedToMe[i] += balance;
                        }
                    }
                } while (cursor.moveToNext());
            }
        }

        LinearLayout summary = new LinearLayout(this);
        summary.setOrientation(LinearLayout.VERTICAL);
        summary.setPadding(dp(12), dp(10), dp(12), dp(10));
        android.graphics.drawable.GradientDrawable summaryBg = new android.graphics.drawable.GradientDrawable();
        summaryBg.setColor(CARD_DARK);
        summaryBg.setCornerRadius(dp(22));
        summaryBg.setStroke(dp(2), BORDER);
        summary.setBackground(summaryBg);

        TextView heading = makeText("بیلانس مجموعی همه صراف‌ها", 19);
        heading.setTextColor(Color.WHITE);
        summary.addView(heading);

        boolean hasAnyBalance = false;
        for (int i = 0; i < currencies.length; i++) {
            if (owedByMe[i] > 0.000001) {
                summary.addView(makeText(
                        currencies[i] + " — صراف‌ها طلبکار هستند: "+
                        String.format(Locale.US, "%,.2f", owedByMe[i]), 15));
                hasAnyBalance = true;
            }
            if (owedToMe[i] > 0.000001) {
                summary.addView(makeText(
                        currencies[i] + " — صراف‌ها بدهکار هستند: "+
                        String.format(Locale.US, "%,.2f", owedToMe[i]), 15));
                hasAnyBalance = true;
            }
        }
        if (!hasAnyBalance) {
            summary.addView(makeText("فعلاً هیچ بیلانس باقی‌دار وجود ندارد", 15));
        }
        Button shareAll = new Button(this);
        shareAll.setText("اشتراک بیلانس مجموعی صراف‌ها");
        summary.addView(shareAll);
        shareAll.setOnClickListener(v -> shareAllBrokerBalances(owedByMe, owedToMe));

        LinearLayout.LayoutParams params =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        params.setMargins(0, dp(10), 0, dp(10));
        root.addView(summary, params);
    }

    private void loadBrokers() {
        listLayout.removeAllViews();

        try (Cursor cursor = db.getAllBrokers()) {
            if (cursor == null || !cursor.moveToFirst()) {
                listLayout.addView(makeText(
                        "هنوز صرافی ثبت نشده است", 16));
                return;
            }

            do {
                long id = cursor.getLong(
                        cursor.getColumnIndexOrThrow("id"));

                String name = cursor.getString(cursor.getColumnIndexOrThrow("name"));
                String phone = cursor.getString(cursor.getColumnIndexOrThrow("phone"));
                String address = cursor.getString(cursor.getColumnIndexOrThrow("address"));

                addBrokerCard(id, name, phone, address);

            } while (cursor.moveToNext());

        } catch (Exception e) {
            listLayout.addView(makeText(
                    "خطا: " + e.getMessage(), 14));
        }
    }

    private void addBrokerCard(long brokerId, String name, String phone, String address) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(12), dp(12), dp(12), dp(12));
        android.graphics.drawable.GradientDrawable cardBg = new android.graphics.drawable.GradientDrawable();
        cardBg.setColor(CARD_DARK);
        cardBg.setCornerRadius(dp(22));
        cardBg.setStroke(dp(2), BORDER);
        card.setBackground(cardBg);

        LinearLayout.LayoutParams cardParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);

        cardParams.setMargins(0, dp(10), 0, dp(10));
        listLayout.addView(card, cardParams);

        TextView brokerName = makeText("نام صراف: " + name, 19);
        brokerName.setTextColor(Color.WHITE);
        brokerName.setClickable(true);
        brokerName.setFocusable(true);
        brokerName.setOnClickListener(v -> openBrokerProfile(brokerId, name));
        card.addView(brokerName);
        if (phone != null && !phone.trim().isEmpty()) card.addView(makeText("شماره: " + phone, 15));
        if (address != null && !address.trim().isEmpty()) card.addView(makeText("آدرس: " + address, 15));

        card.addView(makeText("مانده حساب به تفکیک ارز:", 16));

        boolean hasBrokerBalance = false;
        for (String currency : currencies) {
            double balance = db.getBrokerBalance(brokerId, currency);
            if (Math.abs(balance) <= 0.000001) continue;

            hasBrokerBalance = true;
            String status = balance < 0
                    ? "طلبکار" : "بدهکار";
            String line = currency + ": " +
                    String.format(Locale.US, "%,.2f", Math.abs(balance))
                    + " — " + status;
            card.addView(makeText(line, 15));
        }
        if (!hasBrokerBalance) {
            card.addView(makeText("بیلانس: 0 (تسویه)", 15));
        }

        Button shareButton = new Button(this);
        shareButton.setText("اشتراک بیلانس صراف");
        card.addView(shareButton);
        shareButton.setOnClickListener(v -> shareBrokerBalance(brokerId, name));

        View divider = new View(this);
        divider.setBackgroundColor(BORDER);

        listLayout.addView(divider,
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));
    }

    private void openBrokerProfile(long brokerId, String name) {
        Intent intent = new Intent(this, AccountDetailsActivity.class);
        intent.putExtra("account_type", "broker");
        intent.putExtra("account_id", brokerId);
        intent.putExtra("account_name", name == null ? "" : name);
        startActivity(intent);
    }

    private void shareBrokerBalance(long brokerId, String name) {
        StringBuilder message = new StringBuilder("بیلانس صراف: ").append(name).append("\n\n");
        boolean any = false;
        for (String currency : currencies) {
            double balance = db.getBrokerBalance(brokerId, currency);
            if (Math.abs(balance) <= 0.000001) continue;
            any = true;
            message.append(currency).append(": ")
                    .append(String.format(Locale.US, "%,.2f", Math.abs(balance)))
                    .append(" — ")
                    .append(balance < 0 ? "صراف طلبکار است" : "صراف بدهکار است")
                    .append("\n");
        }
        if (!any) message.append("بیلانس صفر است؛ حساب تسویه می‌باشد.");
        shareText(message.toString(), "اشتراک بیلانس صراف");
    }

    private void shareAllBrokerBalances(double[] owedByMe, double[] owedToMe) {
        StringBuilder message = new StringBuilder("بیلانس مجموعی همه صراف‌ها\n\n");
        boolean any = false;
        for (int i = 0; i < currencies.length; i++) {
            if (owedByMe[i] > 0.000001) {
                any = true;
                message.append(currencies[i]).append(": من به صراف‌ها باقی‌دار هستم: ")
                        .append(String.format(Locale.US, "%,.2f", owedByMe[i])).append("\n");
            }
            if (owedToMe[i] > 0.000001) {
                any = true;
                message.append(currencies[i]).append(": من از صراف‌ها طلبکار هستم: ")
                        .append(String.format(Locale.US, "%,.2f", owedToMe[i])).append("\n");
            }
        }
        if (!any) message.append("بیلانس صفر است؛ حساب‌ها تسویه می‌باشد.");
        shareText(message.toString(), "اشتراک بیلانس مجموعی");
    }

    private void shareText(String text, String title) {
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType("text/plain");
        intent.putExtra(Intent.EXTRA_TEXT, text);
        startActivity(Intent.createChooser(intent, title));
    }

    private void showBrokerLedger(long brokerId, String name) {
        root.removeAllViews();

        TextView title = makeText(
                "دفتر حساب صراف: " + name, 22);
        title.setTextColor(Color.rgb(20, 80, 130));
        root.addView(title);

        Button back = new Button(this);
        back.setText("بازگشت به فهرست صراف‌ها");
        root.addView(back);
        back.setOnClickListener(v -> showBrokerList());

        root.addView(makeText("مانده حساب:", 18));

        boolean hasLedgerBalance = false;
        for (String currency : currencies) {
            double balance = db.getBrokerBalance(brokerId, currency);
            if (Math.abs(balance) <= 0.000001) continue;
            hasLedgerBalance = true;
            String status = balance < 0
                    ? "طلبکار" : "بدهکار";
            root.addView(makeText(
                    currency + ": " +
                    String.format(Locale.US, "%,.2f", Math.abs(balance)) +
                    " — " + status, 16));
        }
        if (!hasLedgerBalance) {
            root.addView(makeText("بیلانس: 0 (تسویه)", 16));
        }

        root.addView(makeText("فهرست حواله‌ها:", 19));

        try (Cursor cursor = db.getBrokerLedger(brokerId)) {
            if (cursor == null || !cursor.moveToFirst()) {
                root.addView(makeText(
                        "هنوز حواله‌ای برای این صراف ثبت نشده است", 16));
                return;
            }

            do {
                String tracking = getColumn(cursor, "tracking_number");
                String direction = getColumn(cursor, "direction");
                String currency = getColumn(cursor, "currency_code");
                String description = getColumn(cursor, "description");
                String date = getColumn(cursor, "date");

                double amount = cursor.getDouble(
                        cursor.getColumnIndexOrThrow("amount"));

                String type = "OUTGOING".equals(direction)
                        ? "ارسالی" : "دریافتی";

                String details =
                        "نمبر حواله: " + tracking +
                        "\nنوع: " + type +
                        "\nشرح: " + description +
                        "\nمبلغ: " +
                        String.format(Locale.US, "%,.2f",
                                Math.abs(amount)) + " " + currency +
                        "\nتاریخ: " + date;

                TextView item = makeText(details, 15);
                item.setTextColor(Color.WHITE);
                item.setPadding(dp(14), dp(14), dp(14), dp(14));
                item.setBackgroundColor(CARD_DARK);

                root.addView(item);

                View divider = new View(this);
                divider.setBackgroundColor(Color.LTGRAY);

                root.addView(divider,
                        new LinearLayout.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                dp(1)));

            } while (cursor.moveToNext());

        } catch (Exception e) {
            root.addView(makeText(
                    "خطا در نمایش دفتر: " + e.getMessage(), 14));
        }
    }

    private String getColumn(Cursor cursor, String column) {
        int index = cursor.getColumnIndex(column);

        if (index < 0) {
            return "";
        }

        String value = cursor.getString(index);
        return value == null ? "" : value;
    }

    @Override
    protected void onResume() {
        super.onResume();

        if (!addFormOnly && db != null && listLayout != null) {
            showBrokerList();
        }
    }

    @Override
    protected void onDestroy() {
        if (db != null) {
            db.close();
        }
        super.onDestroy();
    }
}
