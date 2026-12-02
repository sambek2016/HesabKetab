package com.example.hesabketab;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.text.InputType;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.widget.*;
import android.database.Cursor;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;

public class RemittanceActivity extends Activity {

    private DatabaseHelper db;

    private EditText tracking, sender, receiver;
    private EditText city, amount, rate, fee, date, note, search;

    private Spinner direction, currency, paymentCurrency, feeCurrency;
    private Spinner senderCustomer, receiverCustomer, brokerSpinner;

    private LinearLayout listLayout;
    private Button saveButton;
    private TextView paymentPreview;

    private final ArrayList<Long> customerIds = new ArrayList<>();
    private final ArrayList<String> customerNames = new ArrayList<>();

    private final ArrayList<Long> brokerIds = new ArrayList<>();
    private final ArrayList<String> brokerNames = new ArrayList<>();

    private long editingId = -1;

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
        root.setPadding(18, 18, 18, 18);
        root.setBackgroundColor(Color.WHITE);

        scroll.addView(root);
        setContentView(scroll);

        addTitle(root, "ثبت و مدیریت حواله");

        tracking = addInput(root, "نمبر حواله (اختیاری)");

        direction = addSpinner(root,
                new String[]{"حواله ارسالی", "حواله دریافتی"});

        addTitle(root, "مشخصات فرستنده");

        sender = addInput(root, "نام فرستنده");

        addText(root, "حساب مشتری فرستنده:");
        senderCustomer = addSpinner(root,
                new String[]{"بدون اتصال به حساب"});

        addTitle(root, "مشخصات گیرنده");

        receiver = addInput(root, "نام گیرنده");

        addText(root, "حساب مشتری گیرنده:");
        receiverCustomer = addSpinner(root,
                new String[]{"بدون اتصال به حساب"});

        addTitle(root, "مشخصات حواله");

        city = addInput(root, "مقصد");

        addText(root, "مبلغ حواله:");
        amount = addInput(root, "مبلغ حواله", true);

        addText(root, "ارز حواله:");
        currency = addSpinner(root, currencies);

        addText(root, "ارز پرداخت:");
        paymentCurrency = addSpinner(root, currencies);

        rate = addInput(root,
                "نرخ تبدیل: ۱ واحد ارز پرداخت چند واحد ارز حواله است",
                true);

        paymentPreview = new TextView(this);
        paymentPreview.setText("مبلغ پرداختی: 0");
        paymentPreview.setTextSize(18);
        paymentPreview.setTextColor(Color.rgb(20, 110, 50));
        paymentPreview.setPadding(0, 12, 0, 12);
        root.addView(paymentPreview);

        fee = addInput(root, "کارمزد (اختیاری)", true);
        feeCurrency = addSpinner(root, currencies);
        feeCurrency.setSelection(1);

        date = addInput(root, "تاریخ (مثلاً 2026-12-02)");
        date.setText(today());

        note = addInput(root, "یادداشت");

        addTitle(root, "ارتباط با صراف");
        addText(root, "انتخاب صراف (اختیاری):");

        brokerSpinner = addSpinner(root,
                new String[]{"بدون صراف"});

        saveButton = new Button(this);
        saveButton.setText("ثبت حواله");
        root.addView(saveButton);
        saveButton.setOnClickListener(v -> saveRemittance());

        Button cancelEdit = new Button(this);
        cancelEdit.setText("لغو ویرایش");
        root.addView(cancelEdit);
        cancelEdit.setOnClickListener(v -> clearForm());

        addTitle(root, "جستجوی حواله");

        search = addInput(root, "نام، مبلغ، تاریخ یا نمبر حواله");

        Button searchButton = new Button(this);
        searchButton.setText("جستجو");
        root.addView(searchButton);
        searchButton.setOnClickListener(v -> searchRemittances());

        Button allButton = new Button(this);
        allButton.setText("نمایش تمام حواله‌ها");
        root.addView(allButton);
        allButton.setOnClickListener(v -> loadRemittances());

        addTitle(root, "فهرست حواله‌ها");

        listLayout = new LinearLayout(this);
        listLayout.setOrientation(LinearLayout.VERTICAL);
        root.addView(listLayout);

        loadCustomers();
        loadBrokers();
        loadRemittances();

        TextWatcher calculationWatcher = new TextWatcher() {
            @Override
            public void beforeTextChanged(
                    CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(
                    CharSequence s, int start, int before, int count) {
                updatePaymentPreview();
            }

            @Override
            public void afterTextChanged(Editable s) {
            }
        };

        amount.addTextChangedListener(calculationWatcher);
        rate.addTextChangedListener(calculationWatcher);

        paymentCurrency.setOnItemSelectedListener(
                new AdapterView.OnItemSelectedListener() {
                    @Override
                    public void onItemSelected(
                            AdapterView<?> parent, View view,
                            int position, long id) {
                        updatePaymentPreview();
                    }

                    @Override
                    public void onNothingSelected(AdapterView<?> parent) {
                    }
                });

        senderCustomer.setOnItemSelectedListener(
                new AdapterView.OnItemSelectedListener() {
                    @Override
                    public void onItemSelected(
                            AdapterView<?> parent, View view,
                            int position, long id) {
                        if (position > 0 &&
                                position < customerNames.size()) {
                            sender.setText(customerNames.get(position));
                        }
                    }

                    @Override
                    public void onNothingSelected(AdapterView<?> parent) {
                    }
                });

        receiverCustomer.setOnItemSelectedListener(
                new AdapterView.OnItemSelectedListener() {
                    @Override
                    public void onItemSelected(
                            AdapterView<?> parent, View view,
                            int position, long id) {
                        if (position > 0 &&
                                position < customerNames.size()) {
                            receiver.setText(customerNames.get(position));
                        }
                    }

                    @Override
                    public void onNothingSelected(AdapterView<?> parent) {
                    }
                });

        updatePaymentPreview();
    }

    private String today() {
        return new SimpleDateFormat(
                "yyyy-MM-dd", Locale.getDefault()).format(new Date());
    }

    private void addTitle(LinearLayout layout, String text) {
        TextView title = new TextView(this);
        title.setText(text);
        title.setTextSize(20);
        title.setTextColor(Color.rgb(20, 80, 130));
        title.setPadding(0, 18, 0, 10);
        layout.addView(title);
    }

    private void addText(LinearLayout layout, String text) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(15);
        view.setTextColor(Color.DKGRAY);
        layout.addView(view);
    }

    private EditText addInput(LinearLayout layout, String hint) {
        return addInput(layout, hint, false);
    }

    private EditText addInput(
            LinearLayout layout, String hint, boolean number) {

        EditText input = new EditText(this);
        input.setHint(hint);
        input.setSingleLine(true);

        if (number) {
            input.setInputType(
                    InputType.TYPE_CLASS_NUMBER |
                    InputType.TYPE_NUMBER_FLAG_DECIMAL |
                    InputType.TYPE_NUMBER_FLAG_SIGNED);
        }

        layout.addView(input);
        return input;
    }

    private Spinner addSpinner(LinearLayout layout, String[] items) {
        Spinner spinner = new Spinner(this);

        ArrayAdapter<String> adapter = new ArrayAdapter<>(
                this,
                android.R.layout.simple_spinner_item,
                items);

        adapter.setDropDownViewResource(
                android.R.layout.simple_spinner_dropdown_item);

        spinner.setAdapter(adapter);
        layout.addView(spinner);

        return spinner;
    }

    private void updatePaymentPreview() {
        try {
            String amountText = amount.getText().toString().trim();
            String rateText = rate.getText().toString().trim();

            double amountValue = amountText.isEmpty()
                    ? 0 : Double.parseDouble(amountText);

            double rateValue = rateText.isEmpty()
                    ? 1 : Double.parseDouble(rateText);

            if (rateValue <= 0) {
                paymentPreview.setText(
                        "نرخ تبدیل باید بیشتر از صفر باشد");
                return;
            }

            double paymentAmount = amountValue / rateValue;

            String paymentCode = paymentCurrency.getSelectedItem() == null
                    ? "AFN"
                    : paymentCurrency.getSelectedItem().toString();

            paymentPreview.setText(
                    String.format(
                            Locale.US,
                            "مبلغ پرداختی: %.2f %s",
                            paymentAmount,
                            paymentCode));
        } catch (Exception e) {
            paymentPreview.setText(
                    "مبلغ پرداختی: قابل محاسبه نیست");
        }
    }

    private void loadCustomers() {
        customerIds.clear();
        customerNames.clear();

        customerIds.add(0L);
        customerNames.add("بدون اتصال به حساب");

        try (Cursor cursor = db.getAllCustomers()) {
            while (cursor.moveToNext()) {
                customerIds.add(cursor.getLong(
                        cursor.getColumnIndexOrThrow("id")));

                customerNames.add(cursor.getString(
                        cursor.getColumnIndexOrThrow("name")));
            }
        }

        setCustomerSpinner(senderCustomer);
        setCustomerSpinner(receiverCustomer);
    }

    private void setCustomerSpinner(Spinner spinner) {
        ArrayAdapter<String> adapter = new ArrayAdapter<>(
                this,
                android.R.layout.simple_spinner_item,
                customerNames);

        adapter.setDropDownViewResource(
                android.R.layout.simple_spinner_dropdown_item);

        spinner.setAdapter(adapter);
    }

    private void loadBrokers() {
        brokerIds.clear();
        brokerNames.clear();

        brokerIds.add(0L);
        brokerNames.add("بدون صراف");

        try (Cursor cursor = db.getAllBrokers()) {
            while (cursor.moveToNext()) {
                brokerIds.add(cursor.getLong(
                        cursor.getColumnIndexOrThrow("id")));

                brokerNames.add(cursor.getString(
                        cursor.getColumnIndexOrThrow("name")));
            }
        }

        ArrayAdapter<String> adapter = new ArrayAdapter<>(
                this,
                android.R.layout.simple_spinner_item,
                brokerNames);

        adapter.setDropDownViewResource(
                android.R.layout.simple_spinner_dropdown_item);

        brokerSpinner.setAdapter(adapter);
    }

    private long selectedCustomer(Spinner spinner) {
        int position = spinner.getSelectedItemPosition();

        if (position < 1 || position >= customerIds.size()) {
            return 0;
        }

        return customerIds.get(position);
    }

    private long selectedBroker() {
        int position = brokerSpinner.getSelectedItemPosition();

        if (position < 1 || position >= brokerIds.size()) {
            return 0;
        }

        return brokerIds.get(position);
    }

    private void saveRemittance() {
        try {
            String senderName = sender.getText().toString().trim();
            String receiverName = receiver.getText().toString().trim();
            String amountText = amount.getText().toString().trim();
            String trackingNumber = tracking.getText().toString().trim();

            if (senderName.isEmpty()) {
                sender.setError("نام فرستنده را وارد کنید");
                return;
            }

            if (receiverName.isEmpty()) {
                receiver.setError("نام گیرنده را وارد کنید");
                return;
            }

            if (amountText.isEmpty()) {
                amount.setError("مبلغ حواله را وارد کنید");
                return;
            }

            double amountValue = Double.parseDouble(amountText);

            double rateValue = rate.getText().toString().trim().isEmpty()
                    ? 1 : Double.parseDouble(
                            rate.getText().toString().trim());

            double feeValue = fee.getText().toString().trim().isEmpty()
                    ? 0 : Double.parseDouble(
                            fee.getText().toString().trim());

            if (amountValue <= 0 || rateValue <= 0 || feeValue < 0) {
                message(
                        "مبلغ و نرخ باید مثبت و کارمزد صفر یا بیشتر باشد");
                return;
            }

            double paymentAmount = amountValue / rateValue;

            if (trackingNumber.isEmpty()) {
                trackingNumber = "HK-" +
                        UUID.randomUUID().toString()
                                .substring(0, 8)
                                .toUpperCase(Locale.ROOT);

                tracking.setText(trackingNumber);
            }

            String dateValue = date.getText().toString().trim();

            if (dateValue.isEmpty()) {
                dateValue = today();
            }

            String directionValue =
                    direction.getSelectedItemPosition() == 0
                            ? "OUTGOING" : "INCOMING";

            long senderId = selectedCustomer(senderCustomer);
            long receiverId = selectedCustomer(receiverCustomer);
            long brokerId = selectedBroker();

            String currencyValue =
                    currency.getSelectedItem().toString();

            String paymentCurrencyValue =
                    paymentCurrency.getSelectedItem().toString();

            String feeCurrencyValue =
                    feeCurrency.getSelectedItem().toString();

            if (editingId == -1) {

                long result = db.addRemittance(
                        trackingNumber,
                        directionValue,
                        senderName,
                        "",
                        receiverName,
                        "",
                        "",
                        city.getText().toString().trim(),
                        amountValue,
                        currencyValue,
                        rateValue,
                        feeValue,
                        feeCurrencyValue,
                        dateValue,
                        note.getText().toString().trim(),
                        senderId,
                        receiverId,
                        brokerId,
                        paymentCurrencyValue,
                        paymentAmount
                );

                if (result != -1) {
                    message("حواله ثبت شد. نمبر: " + trackingNumber);
                    clearForm();
                    loadRemittances();
                } else {
                    message("ثبت حواله انجام نشد. نمبر را بررسی کنید");
                }

            } else {

                boolean success = db.updateRemittance(
                        editingId,
                        trackingNumber,
                        directionValue,
                        senderName,
                        "",
                        receiverName,
                        "",
                        "",
                        city.getText().toString().trim(),
                        amountValue,
                        currencyValue,
                        rateValue,
                        feeValue,
                        feeCurrencyValue,
                        dateValue,
                        note.getText().toString().trim(),
                        senderId,
                        receiverId,
                        brokerId,
                        paymentCurrencyValue,
                        paymentAmount
                );

                if (success) {
                    message("حواله و حساب‌ها اصلاح شد");
                    clearForm();
                    loadRemittances();
                } else {
                    message("ویرایش انجام نشد. نمبر حواله را بررسی کنید");
                }
            }

        } catch (Exception e) {
            message("خطا: " + e.getMessage());
        }
    }

    private void searchRemittances() {
        String query = search.getText().toString().trim();

        if (query.isEmpty()) {
            loadRemittances();
            return;
        }

        try (Cursor cursor = db.searchRemittances(query)) {
            showCursorResults(cursor);
        } catch (Exception e) {
            message("خطا در جستجو: " + e.getMessage());
        }
    }

    private void loadRemittances() {
        try (Cursor cursor = db.getAllRemittances()) {
            showCursorResults(cursor);
        } catch (Exception e) {
            message("خطا در دریافت حواله‌ها: " + e.getMessage());
        }
    }

    private void showCursorResults(Cursor cursor) {
        listLayout.removeAllViews();

        if (cursor == null || !cursor.moveToFirst()) {
            addText(listLayout, "حواله‌ای پیدا نشد");
            return;
        }

        do {
            showRemittance(cursor);
        } while (cursor.moveToNext());
    }

    private void showRemittance(Cursor cursor) {
        long id = cursor.getLong(
                cursor.getColumnIndexOrThrow("id"));

        String trackingNumber = getString(cursor, "tracking_number");
        String dir = getString(cursor, "direction");
        String senderName = getString(cursor, "sender_name");
        String receiverName = getString(cursor, "receiver_name");
        String currencyCode = getString(cursor, "currency_code");

        String paymentCurrencyCode =
                getString(cursor, "payment_currency_code");

        String feeCode = getString(cursor, "fee_currency_code");
        String currentStatus = getString(cursor, "status");
        String dateValue = getString(cursor, "date");

        long brokerId = cursor.getLong(
                cursor.getColumnIndexOrThrow("broker_id"));

        String brokerName = getBrokerName(brokerId);

        double amountValue = cursor.getDouble(
                cursor.getColumnIndexOrThrow("amount"));

        double paymentAmount = cursor.getDouble(
                cursor.getColumnIndexOrThrow("payment_amount"));

        double feeValue = cursor.getDouble(
                cursor.getColumnIndexOrThrow("fee"));

        String details =
                "نمبر حواله: " + trackingNumber +
                "\nنوع: " + ("OUTGOING".equals(dir)
                        ? "ارسالی" : "دریافتی") +
                "\nفرستنده: " + senderName +
                "\nگیرنده: " + receiverName +
                "\nصراف: " + brokerName +
                "\nمقصد: " + getString(cursor, "destination_city") +
                "\nمبلغ حواله: " + amountValue + " " + currencyCode +
                "\nمبلغ پرداختی: " + paymentAmount +
                        " " + paymentCurrencyCode +
                "\nکارمزد: " + feeValue + " " + feeCode +
                "\nتاریخ: " + dateValue +
                "\nوضعیت: " + statusText(currentStatus);

        TextView item = new TextView(this);
        item.setText(details);
        item.setTextSize(16);
        item.setTextColor(Color.BLACK);
        item.setPadding(14, 14, 14, 14);
        item.setBackgroundColor(Color.rgb(240, 245, 250));
        listLayout.addView(item);

        Button edit = new Button(this);
        edit.setText("ویرایش حواله");
        listLayout.addView(edit);
        edit.setOnClickListener(v -> editRemittance(id));

        Spinner statusSpinner = addSpinner(listLayout,
                new String[]{"در انتظار", "پرداخت شده", "لغو شده"});

        if ("PAID".equals(currentStatus)) {
            statusSpinner.setSelection(1);
        } else if ("CANCELLED".equals(currentStatus)) {
            statusSpinner.setSelection(2);
        }

        Button update = new Button(this);
        update.setText("ثبت تغییر وضعیت");
        listLayout.addView(update);

        update.setOnClickListener(v -> {
            String newStatus;
            int selected = statusSpinner.getSelectedItemPosition();

            if (selected == 1) {
                newStatus = "PAID";
            } else if (selected == 2) {
                newStatus = "CANCELLED";
            } else {
                newStatus = "PENDING";
            }

            boolean ok = db.updateRemittanceStatus(id, newStatus);

            message(ok ? "وضعیت حواله تغییر کرد"
                    : "تغییر وضعیت انجام نشد");

            loadRemittances();
        });

        View line = new View(this);
        line.setBackgroundColor(Color.LTGRAY);

        LinearLayout.LayoutParams params =
                new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT, 2);

        params.setMargins(0, 18, 0, 18);
        listLayout.addView(line, params);
    }

    private String getBrokerName(long brokerId) {
        if (brokerId <= 0) {
            return "بدون صراف";
        }

        try (Cursor cursor = db.getAllBrokers()) {
            while (cursor.moveToNext()) {
                long id = cursor.getLong(
                        cursor.getColumnIndexOrThrow("id"));

                if (id == brokerId) {
                    return cursor.getString(
                            cursor.getColumnIndexOrThrow("name"));
                }
            }
        }

        return "بدون صراف";
    }

    private void editRemittance(long id) {
        try (Cursor cursor = db.getRemittanceById(id)) {
            if (cursor == null || !cursor.moveToFirst()) {
                message("حواله پیدا نشد");
                return;
            }

            editingId = id;

            tracking.setText(getString(cursor, "tracking_number"));

            direction.setSelection(
                    "INCOMING".equals(getString(cursor, "direction"))
                            ? 1 : 0);

            sender.setText(getString(cursor, "sender_name"));
            receiver.setText(getString(cursor, "receiver_name"));

            city.setText(getString(cursor, "destination_city"));

            amount.setText(String.valueOf(cursor.getDouble(
                    cursor.getColumnIndexOrThrow("amount"))));

            rate.setText(String.valueOf(cursor.getDouble(
                    cursor.getColumnIndexOrThrow("exchange_rate"))));

            fee.setText(String.valueOf(cursor.getDouble(
                    cursor.getColumnIndexOrThrow("fee"))));

            date.setText(getString(cursor, "date"));
            note.setText(getString(cursor, "note"));

            selectSpinner(
                    currency,
                    getString(cursor, "currency_code"));

            selectSpinner(
                    paymentCurrency,
                    getString(cursor, "payment_currency_code"));

            selectSpinner(
                    feeCurrency,
                    getString(cursor, "fee_currency_code"));

            long senderId = cursor.getLong(
                    cursor.getColumnIndexOrThrow("sender_customer_id"));

            long receiverId = cursor.getLong(
                    cursor.getColumnIndexOrThrow("receiver_customer_id"));

            long brokerId = cursor.getLong(
                    cursor.getColumnIndexOrThrow("broker_id"));

            selectCustomer(senderCustomer, senderId);
            selectCustomer(receiverCustomer, receiverId);
            selectBroker(brokerId);

            updatePaymentPreview();

            saveButton.setText("ذخیره تغییرات حواله");

            message("حواله برای ویرایش آماده شد");

        } catch (Exception e) {
            message("خطا در باز کردن حواله: " + e.getMessage());
        }
    }

    private void selectBroker(long brokerId) {
        for (int i = 0; i < brokerIds.size(); i++) {
            if (brokerIds.get(i) == brokerId) {
                brokerSpinner.setSelection(i);
                return;
            }
        }

        brokerSpinner.setSelection(0);
    }

    private String getString(Cursor cursor, String column) {
        int index = cursor.getColumnIndexOrThrow(column);
        String value = cursor.getString(index);
        return value == null ? "" : value;
    }

    private void selectSpinner(Spinner spinner, String value) {
        for (int i = 0; i < spinner.getCount(); i++) {
            if (spinner.getItemAtPosition(i).toString().equals(value)) {
                spinner.setSelection(i);
                return;
            }
        }
    }

    private void selectCustomer(Spinner spinner, long customerId) {
        for (int i = 0; i < customerIds.size(); i++) {
            if (customerIds.get(i) == customerId) {
                spinner.setSelection(i);
                return;
            }
        }

        spinner.setSelection(0);
    }

    private String statusText(String status) {
        if ("PAID".equals(status)) {
            return "پرداخت شده";
        }

        if ("CANCELLED".equals(status)) {
            return "لغو شده";
        }

        return "در انتظار";
    }

    private void clearForm() {
        editingId = -1;

        tracking.setText("");
        sender.setText("");
        receiver.setText("");
        city.setText("");
        amount.setText("");
        rate.setText("");
        fee.setText("");
        note.setText("");

        date.setText(today());

        direction.setSelection(0);
        currency.setSelection(0);
        paymentCurrency.setSelection(0);
        feeCurrency.setSelection(1);

        senderCustomer.setSelection(0);
        receiverCustomer.setSelection(0);
        brokerSpinner.setSelection(0);

        saveButton.setText("ثبت حواله");

        updatePaymentPreview();
    }

    private void message(String text) {
        Toast.makeText(
                this,
                text,
                Toast.LENGTH_LONG).show();
    }

    @Override
    protected void onResume() {
        super.onResume();

        if (db != null && brokerSpinner != null) {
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
