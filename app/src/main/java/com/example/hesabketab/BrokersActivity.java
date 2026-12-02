package com.example.hesabketab;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.content.ContentValues;
import android.content.Context;
import android.view.View;
import android.widget.*;

public class BrokersActivity extends Activity {

    private BrokerDb db;
    private EditText nameInput;
    private LinearLayout listLayout;

    private final String[] currencies = {
            "USD", "AFN", "PKR", "IRR", "SAR", "TRY"
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        db = new BrokerDb(this);

        ScrollView scroll = new ScrollView(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(18, 18, 18, 18);
        root.setBackgroundColor(Color.WHITE);
        scroll.addView(root);
        setContentView(scroll);

        TextView title = new TextView(this);
        title.setText("مدیریت صراف‌ها");
        title.setTextSize(24);
        title.setTextColor(Color.rgb(20, 80, 130));
        root.addView(title);

        nameInput = new EditText(this);
        nameInput.setHint("نام صراف را وارد کنید");
        root.addView(nameInput);

        Button addButton = new Button(this);
        addButton.setText("اضافه کردن صراف");
        root.addView(addButton);

        addButton.setOnClickListener(v -> addBroker());

        TextView info = new TextView(this);
        info.setText("بیلانس مثبت: صراف از ما طلبکار است\n" +
                "بیلانس منفی: ما از صراف باقی‌دار هستیم");
        info.setTextSize(15);
        info.setTextColor(Color.DKGRAY);
        info.setPadding(0, 15, 0, 15);
        root.addView(info);

        TextView listTitle = new TextView(this);
        listTitle.setText("فهرست صراف‌ها");
        listTitle.setTextSize(20);
        listTitle.setTextColor(Color.rgb(20, 80, 130));
        root.addView(listTitle);

        listLayout = new LinearLayout(this);
        listLayout.setOrientation(LinearLayout.VERTICAL);
        root.addView(listLayout);

        loadBrokers();
    }

    private void addBroker() {
        String name = nameInput.getText().toString().trim();

        if (name.isEmpty()) {
            nameInput.setError("نام صراف را وارد کنید");
            return;
        }

        long result = db.addBroker(name);

        if (result == -1) {
            Toast.makeText(this,
                    "این نام قبلاً ثبت شده یا خطا رخ داده است",
                    Toast.LENGTH_LONG).show();
        } else {
            nameInput.setText("");
            Toast.makeText(this,
                    "صراف اضافه شد",
                    Toast.LENGTH_SHORT).show();
            loadBrokers();
        }
    }

    private void loadBrokers() {
        listLayout.removeAllViews();

        try (Cursor c = db.getAllBrokers()) {
            if (!c.moveToFirst()) {
                addText(listLayout, "هنوز صرافی ثبت نشده است");
                return;
            }

            do {
                long id = c.getLong(c.getColumnIndexOrThrow("id"));
                String name = c.getString(c.getColumnIndexOrThrow("name"));

                StringBuilder details = new StringBuilder();
                details.append(name).append("\n");

                for (String currency : currencies) {
                    double balance = db.getBalance(id, currency);

                    if (balance > 0) {
                        details.append(currency)
                                .append(": طلبکار ")
                                .append(balance).append("\n");
                    } else if (balance < 0) {
                        details.append(currency)
                                .append(": ما باقی‌دار ")
                                .append(Math.abs(balance)).append("\n");
                    } else {
                        details.append(currency)
                                .append(": تسویه")
                                .append("\n");
                    }
                }

                TextView item = new TextView(this);
                item.setText(details.toString());
                item.setTextSize(16);
                item.setTextColor(Color.BLACK);
                item.setPadding(14, 14, 14, 14);
                item.setBackgroundColor(Color.rgb(240, 245, 250));
                listLayout.addView(item);

                Button detailsButton = new Button(this);
                detailsButton.setText("دیدن حساب و حواله‌های این صراف");
                listLayout.addView(detailsButton);

                detailsButton.setOnClickListener(v ->
                        showBrokerLedger(id, name));

                View line = new View(this);
                line.setBackgroundColor(Color.LTGRAY);
                LinearLayout.LayoutParams params =
                        new LinearLayout.LayoutParams(
                                LinearLayout.LayoutParams.MATCH_PARENT, 2);
                params.setMargins(0, 15, 0, 15);
                listLayout.addView(line, params);

            } while (c.moveToNext());
        }
    }

    private void showBrokerLedger(long brokerId, String brokerName) {
        listLayout.removeAllViews();

        addText(listLayout, "حساب صراف: " + brokerName);

        Button back = new Button(this);
        back.setText("بازگشت به فهرست صراف‌ها");
        listLayout.addView(back);
        back.setOnClickListener(v -> loadBrokers());

        try (Cursor c = db.getLedger(brokerId)) {
            if (!c.moveToFirst()) {
                addText(listLayout, "هنوز حواله‌ای به حساب این صراف وصل نشده است");
                return;
            }

            do {
                String currency = c.getString(
                        c.getColumnIndexOrThrow("currency_code"));
                double amount = c.getDouble(
                        c.getColumnIndexOrThrow("amount"));
                String description = c.getString(
                        c.getColumnIndexOrThrow("description"));
                String date = c.getString(
                        c.getColumnIndexOrThrow("date"));

                addText(listLayout,
                        description + "\nمبلغ: " + amount + " " + currency +
                        "\nتاریخ: " + date);
            } while (c.moveToNext());
        }
    }

    private void addText(LinearLayout layout, String text) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(16);
        view.setTextColor(Color.DKGRAY);
        view.setPadding(8, 12, 8, 12);
        layout.addView(view);
    }

    @Override
    protected void onDestroy() {
        if (db != null) db.close();
        super.onDestroy();
    }

    private static class BrokerDb extends SQLiteOpenHelper {

        BrokerDb(Context context) {
            super(context, "BrokerAccounts.db", null, 1);
        }

        @Override
        public void onCreate(SQLiteDatabase db) {
            db.execSQL("CREATE TABLE brokers (" +
                    "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                    "name TEXT NOT NULL UNIQUE)");

            db.execSQL("CREATE TABLE broker_ledger (" +
                    "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                    "broker_id INTEGER NOT NULL," +
                    "currency_code TEXT NOT NULL," +
                    "amount REAL NOT NULL," +
                    "description TEXT," +
                    "date TEXT NOT NULL)");
        }

        @Override
        public void onUpgrade(SQLiteDatabase db, int oldVersion,
                              int newVersion) {
        }

        long addBroker(String name) {
            ContentValues values = new ContentValues();
            values.put("name", name);
            return getWritableDatabase().insert(
                    "brokers", null, values);
        }

        Cursor getAllBrokers() {
            return getReadableDatabase().rawQuery(
                    "SELECT * FROM brokers ORDER BY id DESC", null);
        }

        double getBalance(long brokerId, String currency) {
            Cursor c = getReadableDatabase().rawQuery(
                    "SELECT COALESCE(SUM(amount),0) FROM broker_ledger " +
                    "WHERE broker_id=? AND currency_code=?",
                    new String[]{
                            String.valueOf(brokerId), currency
                    });
            try {
                return c.moveToFirst() ? c.getDouble(0) : 0;
            } finally {
                c.close();
            }
        }

        Cursor getLedger(long brokerId) {
            return getReadableDatabase().rawQuery(
                    "SELECT * FROM broker_ledger WHERE broker_id=? " +
                    "ORDER BY id DESC",
                    new String[]{String.valueOf(brokerId)});
        }
    }
}
