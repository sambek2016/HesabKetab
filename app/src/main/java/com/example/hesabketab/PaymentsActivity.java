package com.example.hesabketab;

import android.app.Activity;
import android.os.Bundle;
import android.database.Cursor;
import android.graphics.Color;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;

public class PaymentsActivity extends Activity {
    private DatabaseHelper db;
    private Spinner typeSpinner, currencySpinner, customerSpinner, brokerSpinner;
    private EditText amountInput, noteInput;
    private final ArrayList<Long> customerIds = new ArrayList<>();
    private final ArrayList<Long> brokerIds = new ArrayList<>();

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        db = new DatabaseHelper(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(20, 20, 20, 20);
        root.setBackgroundColor(Color.rgb(255, 243, 224));
        ScrollView scroll = new ScrollView(this);
        scroll.addView(root);
        setContentView(scroll);

        TextView title = new TextView(this);
        title.setText("ثبت دریافت و پرداخت");
        title.setTextSize(22);
        title.setTextColor(Color.rgb(230, 81, 0));
        title.setPadding(0, 0, 0, 18);
        root.addView(title);

        typeSpinner = addSpinner(root, new String[]{"دریافت پول", "پرداخت پول"});
        currencySpinner = addSpinner(root, new String[]{"AFN", "USD", "PKR", "IRR", "SAR", "TRY"});
        customerSpinner = addSpinner(root, new String[]{"بدون انتخاب مشتری"});
        loadCustomers();
        brokerSpinner = addSpinner(root, new String[]{"بدون انتخاب صراف"});
        loadBrokers();

        amountInput = addInput(root, "مبلغ");
        amountInput.setInputType(8194);
        noteInput = addInput(root, "توضیحات (اختیاری)");

        Button save = new Button(this);
        save.setText("ثبت دریافت / پرداخت");
        root.addView(save);
        save.setOnClickListener(v -> savePayment());

        TextView hint = new TextView(this);
        hint.setText("دریافت: پولی که از مشتری یا شخص می‌گیرید. پرداخت: پولی که به مشتری یا شخص می‌دهید.");
        hint.setTextSize(14);
        hint.setTextColor(Color.DKGRAY);
        hint.setPadding(0, 14, 0, 0);
        root.addView(hint);
    }

    private Spinner addSpinner(LinearLayout root, String[] items) {
        Spinner spinner = new Spinner(this);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this,
                android.R.layout.simple_spinner_item, items);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinner.setAdapter(adapter);
        root.addView(spinner, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return spinner;
    }

    private EditText addInput(LinearLayout root, String hint) {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setHint(hint);
        root.addView(input);
        return input;
    }

    private void loadCustomers() {
        customerIds.clear();
        customerIds.add(0L);
        ArrayList<String> names = new ArrayList<>();
        names.add("بدون انتخاب مشتری");
        try (Cursor c = db.getAllCustomers()) {
            while (c.moveToNext()) {
                customerIds.add(c.getLong(c.getColumnIndexOrThrow("id")));
                names.add(c.getString(c.getColumnIndexOrThrow("name")));
            }
        }
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this,
                android.R.layout.simple_spinner_item, names);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        customerSpinner.setAdapter(adapter);
    }

    private void loadBrokers() {
        brokerIds.clear();
        brokerIds.add(0L);
        ArrayList<String> names = new ArrayList<>();
        names.add("بدون انتخاب صراف");
        try (Cursor c = db.getAllBrokers()) {
            while (c.moveToNext()) {
                brokerIds.add(c.getLong(c.getColumnIndexOrThrow("id")));
                names.add(c.getString(c.getColumnIndexOrThrow("name")));
            }
        }
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this,
                android.R.layout.simple_spinner_item, names);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        brokerSpinner.setAdapter(adapter);
    }

    private void savePayment() {
        String raw = amountInput.getText().toString().trim().replace(",", "");
        double amount;
        try { amount = Double.parseDouble(raw); }
        catch (Exception e) { amount = 0; }
        if (amount <= 0) {
            amountInput.setError("مبلغ درست وارد کنید");
            return;
        }
        String type = typeSpinner.getSelectedItemPosition() == 0 ? "RECEIVE" : "PAY";
        String currency = currencySpinner.getSelectedItem().toString();
        long customerId = customerIds.get(customerSpinner.getSelectedItemPosition());
        long brokerId = brokerIds.get(brokerSpinner.getSelectedItemPosition());
        String date = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(new Date());
        long id = db.addPayment(customerId, brokerId, 0, type, amount, currency, date,
                noteInput.getText().toString().trim());
        if (id > 0) {
            Toast.makeText(this, "با موفقیت ثبت شد", Toast.LENGTH_SHORT).show();
            amountInput.setText("");
            noteInput.setText("");
        } else {
            Toast.makeText(this, "ثبت انجام نشد", Toast.LENGTH_SHORT).show();
        }
    }

    @Override protected void onDestroy() {
        if (db != null) db.close();
        super.onDestroy();
    }
}
