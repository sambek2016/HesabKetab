package com.example.hesabketab;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.view.View;
import android.widget.*;
import android.text.InputType;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;
import android.database.Cursor;

public class RemittanceActivity extends Activity {

    private DatabaseHelper db;
    private EditText sender, senderPhone, receiver, receiverPhone;
    private EditText country, city, amount, rate, fee, note, search;
    private Spinner direction, currency, feeCurrency, status;
    private LinearLayout listLayout;

    private final String[] currencies = {
            "USD", "AFN", "PKR", "IRR", "SAR", "TRY"
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        db = new DatabaseHelper(this);

        ScrollView scroll = new ScrollView(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(20, 20, 20, 20);
        root.setBackgroundColor(Color.WHITE);
        scroll.addView(root);
        setContentView(scroll);

        addTitle(root, "ثبت حواله جدید");

        direction = addSpinner(root,
                new String[]{"حواله ارسالی", "حواله دریافتی"});
        sender = addInput(root, "نام فرستنده");
        senderPhone = addInput(root, "تلفن فرستنده");
        receiver = addInput(root, "نام گیرنده");
        receiverPhone = addInput(root, "تلفن گیرنده");
        country = addInput(root, "کشور مقصد");
        city = addInput(root, "شهر مقصد");
        amount = addInput(root, "مبلغ حواله", true);
        currency = addSpinner(root, currencies);
        rate = addInput(root, "نرخ تبدیل (مثلاً 1)", true);
        fee = addInput(root, "کارمزد (اختیاری)", true);
        feeCurrency = addSpinner(root, currencies);
        note = addInput(root, "یادداشت");

        Button save = new Button(this);
        save.setText("ثبت حواله");
        root.addView(save);
        save.setOnClickListener(v -> saveRemittance());

        addTitle(root, "جستجوی حواله");
        search = addInput(root, "شماره پیگیری");
        Button find = new Button(this);
        find.setText("جستجو");
        root.addView(find);
        find.setOnClickListener(v -> searchRemittance());

        addTitle(root, "فهرست حواله‌ها");
        listLayout = new LinearLayout(this);
        listLayout.setOrientation(LinearLayout.VERTICAL);
        root.addView(listLayout);

        loadRemittances();
    }

    private void addTitle(LinearLayout layout, String text) {
        TextView title = new TextView(this);
        title.setText(text);
        title.setTextSize(20);
        title.setTextColor(Color.rgb(20, 80, 130));
        title.setPadding(0, 18, 0, 10);
        layout.addView(title);
    }

    private EditText addInput(LinearLayout layout, String hint) {
        return addInput(layout, hint, false);
    }

    private EditText addInput(LinearLayout layout, String hint, boolean number) {
        EditText input = new EditText(this);
        input.setHint(hint);
        input.setSingleLine(true);
        if (number) input.setInputType(
                InputType.TYPE_CLASS_NUMBER |
                InputType.TYPE_NUMBER_FLAG_DECIMAL);
        layout.addView(input);
        return input;
    }

    private Spinner addSpinner(LinearLayout layout, String[] items) {
        Spinner spinner = new Spinner(this);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(
                this, android.R.layout.simple_spinner_item, items);
        adapter.setDropDownViewResource(
                android.R.layout.simple_spinner_dropdown_item);
        spinner.setAdapter(adapter);
        layout.addView(spinner);
        return spinner;
    }

    private void saveRemittance() {
        try {
            String senderName = sender.getText().toString().trim();
            String receiverName = receiver.getText().toString().trim();
            String amountText = amount.getText().toString().trim();

            if (senderName.isEmpty() || receiverName.isEmpty()
                    || amountText.isEmpty()) {
                message("نام فرستنده، نام گیرنده و مبلغ را وارد کنید");
                return;
            }

            double amountValue = Double.parseDouble(amountText);
            double rateValue = rate.getText().toString().trim().isEmpty()
                    ? 1 : Double.parseDouble(rate.getText().toString().trim());
            double feeValue = fee.getText().toString().trim().isEmpty()
                    ? 0 : Double.parseDouble(fee.getText().toString().trim());

            if (amountValue <= 0 || rateValue <= 0 || feeValue < 0) {
                message("مبلغ و نرخ باید مثبت و کارمزد صفر یا بیشتر باشد");
                return;
            }

            String tracking = "HK-" +
                    UUID.randomUUID().toString()
                    .substring(0, 8).toUpperCase(Locale.ROOT);

            String date = new SimpleDateFormat(
                    "yyyy-MM-dd", Locale.getDefault()).format(new Date());

            long result = db.addRemittance(
                    tracking,
                    direction.getSelectedItemPosition() == 0
                            ? "OUTGOING" : "INCOMING",
                    senderName,
                    senderPhone.getText().toString().trim(),
                    receiverName,
                    receiverPhone.getText().toString().trim(),
                    country.getText().toString().trim(),
                    city.getText().toString().trim(),
                    amountValue,
                    currency.getSelectedItem().toString(),
                    rateValue,
                    feeValue,
                    feeCurrency.getSelectedItem().toString(),
                    date,
                    note.getText().toString().trim()
            );

            if (result != -1) {
                message("حواله ثبت شد. شماره پیگیری: " + tracking);
                clearInputs();
                loadRemittances();
            } else {
                message("ثبت حواله انجام نشد");
            }

        } catch (Exception e) {
            message("خطا در ثبت اطلاعات: " + e.getMessage());
        }
    }

    private void searchRemittance() {
        String tracking = search.getText().toString().trim();
        if (tracking.isEmpty()) {
            loadRemittances();
            return;
        }

        Cursor cursor = db.getRemittanceByTrackingNumber(tracking);
        listLayout.removeAllViews();

        if (cursor != null) {
            if (cursor.moveToFirst()) {
                showRemittance(cursor);
            } else {
                addText(listLayout, "حواله‌ای با این شماره پیدا نشد");
            }
            cursor.close();
        }
    }

    private void loadRemittances() {
        listLayout.removeAllViews();
        Cursor cursor = db.getAllRemittances();

        if (cursor != null) {
            if (cursor.moveToFirst()) {
                do {
                    showRemittance(cursor);
                } while (cursor.moveToNext());
            } else {
                addText(listLayout, "هنوز حواله‌ای ثبت نشده است");
            }
            cursor.close();
        }
    }

    private void showRemittance(Cursor cursor) {
        int id = cursor.getInt(cursor.getColumnIndexOrThrow("id"));
        String tracking = cursor.getString(
                cursor.getColumnIndexOrThrow("tracking_number"));
        String dir = cursor.getString(
                cursor.getColumnIndexOrThrow("direction"));
        String senderName = cursor.getString(
                cursor.getColumnIndexOrThrow("sender_name"));
        String receiverName = cursor.getString(
                cursor.getColumnIndexOrThrow("receiver_name"));
        double amountValue = cursor.getDouble(
                cursor.getColumnIndexOrThrow("amount"));
        String currencyCode = cursor.getString(
                cursor.getColumnIndexOrThrow("currency_code"));
        double feeValue = cursor.getDouble(
                cursor.getColumnIndexOrThrow("fee"));
        String feeCode = cursor.getString(
                cursor.getColumnIndexOrThrow("fee_currency_code"));
        String currentStatus = cursor.getString(
                cursor.getColumnIndexOrThrow("status"));

        String details =
                "شماره پیگیری: " + tracking +
                "\nنوع: " + (dir.equals("OUTGOING")
                        ? "ارسالی" : "دریافتی") +
                "\nفرستنده: " + senderName +
                "\nگیرنده: " + receiverName +
                "\nمبلغ: " + amountValue + " " + currencyCode +
                "\nکارمزد: " + feeValue + " " + feeCode +
                "\nوضعیت: " + statusText(currentStatus);

        TextView item = new TextView(this);
        item.setText(details);
        item.setTextSize(16);
        item.setTextColor(Color.BLACK);
        item.setPadding(12, 12, 12, 12);
        item.setBackgroundColor(Color.rgb(240, 245, 250));
        listLayout.addView(item);

        Spinner statusSpinner = addSpinner(listLayout,
                new String[]{"در انتظار", "پرداخت شده", "لغو شده"});

        if ("PAID".equals(currentStatus)) statusSpinner.setSelection(1);
        else if ("CANCELLED".equals(currentStatus))
            statusSpinner.setSelection(2);

        Button update = new Button(this);
        update.setText("تغییر وضعیت");
        listLayout.addView(update);

        update.setOnClickListener(v -> {
            String newStatus;
            int selected = statusSpinner.getSelectedItemPosition();
            if (selected == 1) newStatus = "PAID";
            else if (selected == 2) newStatus = "CANCELLED";
            else newStatus = "PENDING";

            boolean ok = db.updateRemittanceStatus(id, newStatus);
            message(ok ? "وضعیت حواله تغییر کرد" : "تغییر وضعیت انجام نشد");
            loadRemittances();
        });

        View line = new View(this);
        line.setBackgroundColor(Color.LTGRAY);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 2);
        params.setMargins(0, 15, 0, 15);
        listLayout.addView(line, params);
    }

    private String statusText(String status) {
        if ("PAID".equals(status)) return "پرداخت شده";
        if ("CANCELLED".equals(status)) return "لغو شده";
        return "در انتظار";
    }

    private void addText(LinearLayout layout, String text) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(16);
        view.setTextColor(Color.DKGRAY);
        layout.addView(view);
    }

    private void clearInputs() {
        sender.setText("");
        senderPhone.setText("");
        receiver.setText("");
        receiverPhone.setText("");
        country.setText("");
        city.setText("");
        amount.setText("");
        rate.setText("");
        fee.setText("");
        note.setText("");
        direction.setSelection(0);
        currency.setSelection(0);
        feeCurrency.setSelection(1);
    }

    private void message(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }
}
