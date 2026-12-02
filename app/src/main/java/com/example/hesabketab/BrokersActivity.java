package com.example.hesabketab;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.*;

import android.database.Cursor;

import java.util.ArrayList;
import java.util.Locale;

public class BrokersActivity extends Activity {

    private DatabaseHelper db;
    private LinearLayout listLayout;
    private EditText nameInput;

    private final ArrayList<Long> brokerIds = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        db = new DatabaseHelper(this);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(16), dp(16), dp(16));
        root.setBackgroundColor(Color.WHITE);

        setContentView(root);

        TextView title = new TextView(this);
        title.setText("مدیریت صراف‌ها");
        title.setTextSize(24);
        title.setTextColor(Color.rgb(20, 80, 130));
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        nameInput = new EditText(this);
        nameInput.setHint("نام صراف را وارد کنید");
        nameInput.setSingleLine(true);
        root.addView(nameInput);

        Button addButton = new Button(this);
        addButton.setText("ثبت صراف");
        root.addView(addButton);

        addButton.setOnClickListener(v -> addBroker());

        Button refreshButton = new Button(this);
        refreshButton.setText("تازه‌سازی فهرست");
        root.addView(refreshButton);
        refreshButton.setOnClickListener(v -> loadBrokers());

        ScrollView scroll = new ScrollView(this);

        listLayout = new LinearLayout(this);
        listLayout.setOrientation(LinearLayout.VERTICAL);

        scroll.addView(listLayout);

        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        loadBrokers();
    }

    private int dp(int value) {
        return (int) (value * getResources()
                .getDisplayMetrics().density + 0.5f);
    }

    private void addBroker() {
        String name = nameInput.getText().toString().trim();

        if (name.isEmpty()) {
            nameInput.setError("نام صراف را وارد کنید");
            return;
        }

        long result = db.addBroker(name);

        if (result > 0) {
            Toast.makeText(this,
                    "صراف ثبت شد",
                    Toast.LENGTH_LONG).show();

            nameInput.setText("");
            loadBrokers();
        } else {
            Toast.makeText(this,
                    "ثبت صراف انجام نشد",
                    Toast.LENGTH_LONG).show();
        }
    }

    private void loadBrokers() {
        listLayout.removeAllViews();
        brokerIds.clear();

        try (Cursor cursor = db.getAllBrokers()) {

            if (cursor == null || !cursor.moveToFirst()) {
                addText("هنوز صرافی ثبت نشده است");
                return;
            }

            do {
                long id = cursor.getLong(
                        cursor.getColumnIndexOrThrow("id"));

                String name = cursor.getString(
                        cursor.getColumnIndexOrThrow("name"));

                brokerIds.add(id);

                double balance = 0;

                if (cursor.getColumnIndex("balance") >= 0) {
                    balance = cursor.getDouble(
                            cursor.getColumnIndexOrThrow("balance"));
                }

                String currency = "AFN";

                String status;

                if (balance < 0) {
                    status = "ما باقی‌دار";
                } else if (balance > 0) {
                    status = "طلبکار";
                } else {
                    status = "تسویه";
                }

                addBrokerItem(id, name, balance, currency, status);

            } while (cursor.moveToNext());

        } catch (Exception e) {
            addText("خطا در دریافت فهرست: " + e.getMessage());
        }
    }

    private void addBrokerItem(long id, String name,
                               double balance, String currency,
                               String status) {

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(12), dp(12), dp(12), dp(12));
        card.setBackgroundColor(Color.rgb(240, 245, 250));

        LinearLayout.LayoutParams cardParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);

        cardParams.setMargins(0, dp(8), 0, dp(8));

        listLayout.addView(card, cardParams);

        TextView title = new TextView(this);
        title.setText("نام صراف: " + name);
        title.setTextSize(18);
        title.setTextColor(Color.BLACK);
        card.addView(title);

        TextView balanceText = new TextView(this);
        balanceText.setText(
                "مانده حساب: " +
                String.format(Locale.US, "%.2f", balance) +
                " " + currency);

        balanceText.setTextSize(16);
        balanceText.setTextColor(Color.DKGRAY);
        card.addView(balanceText);

        TextView statusText = new TextView(this);
        statusText.setText("وضعیت: " + status);
        statusText.setTextSize(16);
        statusText.setTextColor(Color.rgb(20, 80, 130));
        card.addView(statusText);

        Button detailsButton = new Button(this);
        detailsButton.setText("مشاهده حواله‌های این صراف");
        card.addView(detailsButton);

        detailsButton.setOnClickListener(v -> {
            Toast.makeText(this,
                    "صراف: " + name,
                    Toast.LENGTH_SHORT).show();
        });

        View line = new View(this);
        line.setBackgroundColor(Color.LTGRAY);

        listLayout.addView(line, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));
    }

    private void addText(String text) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(16);
        view.setTextColor(Color.DKGRAY);
        view.setPadding(dp(8), dp(12), dp(8), dp(12));
        listLayout.addView(view);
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
