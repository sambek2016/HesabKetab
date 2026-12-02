package com.example.hesabketab;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.graphics.Typeface;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import android.database.Cursor;
import android.graphics.Color;

public class BrokersActivity extends Activity {

    private DatabaseHelper db;
    private LinearLayout listLayout;

    private final String[] currencies = {
            "USD", "AFN", "PKR", "IRR", "SAR", "TRY"
    };

    private int dp(float value) {
        return (int) (value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        db = new DatabaseHelper(this);
        buildScreen();
        loadBrokers();
    }

    private TextView makeText(String value, int size, boolean bold) {
        TextView text = new TextView(this);
        text.setText(value);
        text.setTextSize(size);
        text.setTextColor(Color.BLACK);
        if (bold) text.setTypeface(null, Typeface.BOLD);
        text.setPadding(dp(8), dp(8), dp(8), dp(8));
        return text;
    }

    private Button makeButton(String value) {
        Button button = new Button(this);
        button.setText(value);
        return button;
    }

    private void buildScreen() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(12), dp(12), dp(12), dp(12));
        root.setBackgroundColor(Color.WHITE);

        TextView title = makeText("مدیریت صراف‌ها", 22, true);
        title.setGravity(View.TEXT_ALIGNMENT_CENTER);
        root.addView(title);

        Button addButton = makeButton("افزودن صراف جدید");
        root.addView(addButton);
        addButton.setOnClickListener(v -> showAddBrokerDialog());

        ScrollView scroll = new ScrollView(this);
        listLayout = new LinearLayout(this);
        listLayout.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(listLayout);

        root.addView(scroll, new LinearLayout.LayoutParams(
                LinearLayout.MATCH_PARENT, 0, 1));

        Button backButton = makeButton("بازگشت");
        root.addView(backButton);
        backButton.setOnClickListener(v -> finish());

        setContentView(root);
    }

    private void showAddBrokerDialog() {
        EditText input = new EditText(this);
        input.setHint("نام صراف را وارد کنید");
        input.setSingleLine(true);

        new AlertDialog.Builder(this)
                .setTitle("افزودن صراف")
                .setView(input)
                .setPositiveButton("ذخیره", (dialog, which) -> {
                    String name = input.getText().toString().trim();

                    if (name.isEmpty()) {
                        Toast.makeText(this, "نام صراف را وارد کنید",
                                Toast.LENGTH_SHORT).show();
                        return;
                    }

                    long id = db.addBroker(name);

                    if (id > 0) {
                        Toast.makeText(this, "صراف ذخیره شد",
                                Toast.LENGTH_SHORT).show();
                        loadBrokers();
                    } else {
                        Toast.makeText(this, "ذخیره صراف انجام نشد",
                                Toast.LENGTH_SHORT).show();
                    }
                })
                .setNegativeButton("انصراف", null)
                .show();
    }

    private void loadBrokers() {
        listLayout.removeAllViews();

        Cursor cursor = db.getAllBrokers();

        try {
            if (cursor == null || cursor.getCount() == 0) {
                TextView empty = makeText(
                        "هنوز هیچ صرافی ثبت نشده است.", 16, false);
                listLayout.addView(empty);
                return;
            }

            while (cursor.moveToNext()) {
                long brokerId = cursor.getLong(
                        cursor.getColumnIndexOrThrow("id"));

                String name = cursor.getString(
                        cursor.getColumnIndexOrThrow("name"));

                addBrokerCard(brokerId, name);
            }
        } finally {
            if (cursor != null) cursor.close();
        }
    }

    private void addBrokerCard(long brokerId, String name) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(8), dp(8), dp(8), dp(8));
        card.setBackgroundColor(Color.rgb(240, 240, 240));

        LinearLayout.LayoutParams cardParams =
                new LinearLayout.LayoutParams(
                        LinearLayout.MATCH_PARENT,
                        LinearLayout.WRAP_CONTENT);
        cardParams.setMargins(0, dp(8), 0, dp(8));

        TextView nameText = makeText("صراف: " + name, 19, true);
        card.addView(nameText);

        for (String currency : currencies) {
            double balance = db.getBrokerBalance(brokerId, currency);

            String status;
            if (balance < -0.000001) {
                status = "ما باقی‌دار";
            } else if (balance > 0.000001) {
                status = "طلبکار";
            } else {
                status = "تسویه";
            }

            TextView balanceText = makeText(
                    currency + " : " + formatNumber(Math.abs(balance))
                            + " — " + status,
                    15, false);

            card.addView(balanceText);
        }

        Button detailsButton = makeButton("مشاهده حواله‌ها و حساب صراف");
        card.addView(detailsButton);
        detailsButton.setOnClickListener(
                v -> showBrokerLedger(brokerId, name));

        listLayout.addView(card, cardParams);
    }

    private String formatNumber(double number) {
        return String.format(java.util.Locale.US, "%,.2f", number);
    }

    private void showBrokerLedger(long brokerId, String brokerName) {
        ScrollView scroll = new ScrollView(this);
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(12), dp(8), dp(12), dp(8));
        scroll.addView(content);

        TextView title = makeText(
                "حساب صراف: " + brokerName, 19, true);
        content.addView(title);

        for (String currency : currencies) {
            double balance = db.getBrokerBalance(brokerId, currency);

            String status;
            if (balance < -0.000001) {
                status = "ما باقی‌دار";
            } else if (balance > 0.000001) {
                status = "طلبکار";
            } else {
                status = "تسویه";
            }

            content.addView(makeText(
                    currency + " : " + formatNumber(Math.abs(balance))
                            + " — " + status,
                    15, true));
        }

        content.addView(makeText("فهرست حواله‌ها", 18, true));

        Cursor cursor = db.getBrokerLedger(brokerId);

        try {
            if (cursor == null || cursor.getCount() == 0) {
                content.addView(makeText(
                        "هنوز حواله‌ای برای این صراف ثبت نشده است.",
                        15, false));
            } else {
                while (cursor.moveToNext()) {
                    String tracking = getString(cursor, "tracking_number");
                    String direction = getString(cursor, "direction");
                    String sender = getString(cursor, "sender_name");
                    String receiver = getString(cursor, "receiver_name");
                    String currency = getString(cursor, "currency_code");
                    String date = getString(cursor, "date");
                    String status = getString(cursor, "status");
                    double amount = getDouble(cursor, "amount");

                    String directionText = "OUTGOING".equals(direction)
                            ? "حواله ارسالی"
                            : "حواله دریافتی";

                    String item =
                            "شماره حواله: " + tracking +
                            "\nنوع: " + directionText +
                            "\nفرستنده: " + sender +
                            "\nگیرنده: " + receiver +
                            "\nمبلغ: " + formatNumber(Math.abs(amount))
                            + " " + currency +
                            "\nتاریخ: " + date +
                            "\nوضعیت: " + status;

                    content.addView(makeText(item, 14, false));

                    View line = new View(this);
                    line.setBackgroundColor(Color.LTGRAY);
                    content.addView(line, new LinearLayout.LayoutParams(
                            LinearLayout.MATCH_PARENT, dp(1)));
                }
            }
        } finally {
            if (cursor != null) cursor.close();
        }

        new AlertDialog.Builder(this)
                .setTitle("حساب و حواله‌های صراف")
                .setView(scroll)
                .setPositiveButton("بستن", null)
                .show();
    }

    private String getString(Cursor cursor, String column) {
        int index = cursor.getColumnIndex(column);
        if (index < 0 || cursor.isNull(index)) return "";
        return cursor.getString(index);
    }

    private double getDouble(Cursor cursor, String column) {
        int index = cursor.getColumnIndex(column);
        if (index < 0 || cursor.isNull(index)) return 0;
        return cursor.getDouble(index);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (db != null && listLayout != null) {
            loadBrokers();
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
