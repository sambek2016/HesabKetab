package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.graphics.Color;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import android.database.Cursor;
import android.text.InputType;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class ExchangeActivity extends BaseActivity {
    private DatabaseHelper db;
    private boolean addFormOnly = false;
    private Spinner directionSpinner, currencySpinner, brokerSpinner, customerSpinner;
    private long[] brokerIds = new long[0];
    private long[] customerIds = new long[0];
    private EditText amountInput, rateInput, noteInput;
    private TextView afnPreview, history;
    private final String[] codes = {"USD","AFN","PKR","IRR","SAR","TRY"};

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        db = new DatabaseHelper(this);
        addFormOnly = getIntent().getBooleanExtra("add_form_only", false);
        buildScreen();
        loadHistory();
        loadSavedRate();
    }

    private int dp(int n) {
        return (int)(n * getResources().getDisplayMetrics().density + 0.5f);
    }

    private TextView text(String value, int size) {
        TextView t = new TextView(this);
        t.setText(value);
        t.setTextSize(size);
        t.setTextColor(Color.BLACK);
        t.setPadding(0,dp(7),0,dp(7));
        return t;
    }

    private EditText input(String hint) {
        EditText e = new EditText(this);
        e.setSingleLine(true);
        e.setHint(hint);
        e.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        return e;
    }

    private void buildScreen() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16),dp(16),dp(16),dp(24));
        scroll.addView(root);
        setContentView(scroll);

        TextView title = text("خرید و فروش ارز",23);
        title.setGravity(Gravity.CENTER);
        title.setTextColor(Color.rgb(20,80,130));
        root.addView(title);

        Button plusButton = new Button(this);
        plusButton.setText("+");
        plusButton.setTextSize(24);
        root.addView(plusButton);

        LinearLayout formLayout = new LinearLayout(this);
        formLayout.setOrientation(LinearLayout.VERTICAL);
        root.addView(formLayout);
        formLayout.setVisibility(View.GONE);
        plusButton.setOnClickListener(v -> startActivity(
                new Intent(this, ExchangeActivity.class).putExtra("add_form_only", true)));

        formLayout.addView(text("نوع معامله",16));
        directionSpinner = new Spinner(this);
        directionSpinner.setAdapter(new ArrayAdapter<String>(this,
                android.R.layout.simple_spinner_dropdown_item,
                new String[]{"من از صراف ارز می‌خرم","من به صراف ارز می‌فروشم"}));
        formLayout.addView(directionSpinner);

        formLayout.addView(text("انتخاب صراف",16));
        brokerSpinner = new Spinner(this);
        formLayout.addView(brokerSpinner);
        loadBrokers();

        formLayout.addView(text("انتخاب مشتری",16));
        customerSpinner = new Spinner(this);
        formLayout.addView(customerSpinner);
        loadCustomers();

        formLayout.addView(text("انتخاب ارز",16));
        currencySpinner = new Spinner(this);
        currencySpinner.setAdapter(new ArrayAdapter<String>(this,
                android.R.layout.simple_spinner_dropdown_item,codes));
        formLayout.addView(currencySpinner);

        formLayout.addView(text("مقدار ارز خارجی",16));
        amountInput = input("مبلغ ارز را وارد کنید");
        formLayout.addView(amountInput);

        formLayout.addView(text("نرخ هر واحد به افغانی",16));
        rateInput = input("نرخ را وارد کنید");
        formLayout.addView(rateInput);

        afnPreview = text("مبلغ افغانی: 0.00",17);
        formLayout.addView(afnPreview);

        formLayout.addView(text("یادداشت (اختیاری)",16));
        noteInput = input("یادداشت");
        noteInput.setInputType(InputType.TYPE_CLASS_TEXT);
        formLayout.addView(noteInput);

        Button save = new Button(this);
        save.setText("ثبت معامله");
        formLayout.addView(save);
        save.setOnClickListener(v -> saveTransaction());

        Button refresh = new Button(this);
        refresh.setText("تازه‌سازی معاملات");
        root.addView(refresh);
        refresh.setOnClickListener(v -> loadHistory());

        root.addView(text("معاملات ثبت‌شده",20));
        history = text("",15);
        root.addView(history);
        if (addFormOnly) {
            plusButton.setVisibility(View.GONE);
            formLayout.setVisibility(View.VISIBLE);
            refresh.setVisibility(View.GONE);
            root.getChildAt(4).setVisibility(View.GONE);
            history.setVisibility(View.GONE);
        }

        android.text.TextWatcher watcher = new android.text.TextWatcher() {
            public void beforeTextChanged(CharSequence s,int st,int count,int after) {}
            public void onTextChanged(CharSequence s,int st,int before,int count) { updatePreview(); }
            public void afterTextChanged(android.text.Editable e) {}
        };
        amountInput.addTextChangedListener(watcher);
        rateInput.addTextChangedListener(watcher);
        currencySpinner.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            public void onNothingSelected(android.widget.AdapterView<?> p) {}
            public void onItemSelected(android.widget.AdapterView<?> p,View v,int pos,long id) { loadSavedRate(); }
        });
        directionSpinner.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            public void onNothingSelected(android.widget.AdapterView<?> p) {}
            public void onItemSelected(android.widget.AdapterView<?> p,View v,int pos,long id) { loadSavedRate(); }
        });
    }

    private void loadBrokers() {
        java.util.ArrayList<String> names = new java.util.ArrayList<>();
        java.util.ArrayList<Long> ids = new java.util.ArrayList<>();
        names.add("بدون انتخاب صراف");
        ids.add(0L);

        Cursor c = db.getAllBrokers();
        try {
            while (c.moveToNext()) {
                ids.add(c.getLong(c.getColumnIndexOrThrow("id")));
                names.add(c.getString(c.getColumnIndexOrThrow("name")));
            }
        } finally {
            c.close();
        }

        brokerIds = new long[ids.size()];
        for (int i = 0; i < ids.size(); i++) {
            brokerIds[i] = ids.get(i);
        }

        long presetId = getIntent().getLongExtra("preset_broker_id", 0);
        ensurePresetAccount(ids, names, presetId, getIntent().getStringExtra("preset_account_name"));
        brokerIds = new long[ids.size()];
        for (int i = 0; i < ids.size(); i++) brokerIds[i] = ids.get(i);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this,
                android.R.layout.simple_spinner_item, names);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        brokerSpinner.setAdapter(adapter);
        selectId(brokerSpinner, brokerIds, presetId);
    }

    private void loadCustomers() {
        java.util.ArrayList<String> names = new java.util.ArrayList<>();
        java.util.ArrayList<Long> ids = new java.util.ArrayList<>();
        names.add("بدون انتخاب مشتری");
        ids.add(0L);
        Cursor c = db.getAllCustomers();
        try {
            while (c.moveToNext()) {
                ids.add(c.getLong(c.getColumnIndexOrThrow("id")));
                names.add(c.getString(c.getColumnIndexOrThrow("name")));
            }
        } finally { c.close(); }
        customerIds = new long[ids.size()];
        for (int i = 0; i < ids.size(); i++) customerIds[i] = ids.get(i);
        long presetId = getIntent().getLongExtra("preset_customer_id", 0);
        ensurePresetAccount(ids, names, presetId, getIntent().getStringExtra("preset_account_name"));
        customerIds = new long[ids.size()];
        for (int i = 0; i < ids.size(); i++) customerIds[i] = ids.get(i);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this,
                android.R.layout.simple_spinner_item, names);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        customerSpinner.setAdapter(adapter);
        selectId(customerSpinner, customerIds, presetId);
    }

    private void ensurePresetAccount(java.util.ArrayList<Long> ids, java.util.ArrayList<String> names, long id, String presetName) {
        if (id <= 0) return;
        for (Long existing : ids) if (existing != null && existing.longValue() == id) return;
        if (presetName != null && !presetName.trim().isEmpty()) { ids.add(id); names.add(presetName.trim()); }
    }
    private void selectId(Spinner spinner, long[] ids, long id) {
        if (id <= 0) return;
        for (int i = 0; i < ids.length; i++) if (ids[i] == id) {
            final int position = i;
            spinner.post(() -> spinner.setSelection(position));
            return;
        }
    }

    private void loadSavedRate() {
        if (rateInput == null || currencySpinner == null) return;
        String code = (String)currencySpinner.getSelectedItem();
        if ("AFN".equals(code)) {
            rateInput.setText("1");
            return;
        }
        Cursor c = db.getReadableDatabase().rawQuery(
                "SELECT buy_rate,sell_rate FROM exchange_rates WHERE currency_code=?",
                new String[]{code});
        try {
            if (c.moveToFirst()) {
                double rate = directionSpinner.getSelectedItemPosition()==0
                        ? c.getDouble(0) : c.getDouble(1);
                rateInput.setText(String.valueOf(rate));
            } else {
                rateInput.setText("");
            }
        } finally { c.close(); }
        updatePreview();
    }

    private double number(EditText e) {
        try { return Double.parseDouble(e.getText().toString().trim()); }
        catch (Exception ex) { return 0; }
    }

    private void updatePreview() {
        if (afnPreview == null) return;
        double total = number(amountInput) * number(rateInput);
        afnPreview.setText("مبلغ افغانی: " + String.format(Locale.US,"%,.2f",total));
    }

    private void saveTransaction() {
        String code = (String)currencySpinner.getSelectedItem();
        double amount = number(amountInput);
        double rate = number(rateInput);
        if (amount <= 0 || rate <= 0) {
            Toast.makeText(this,"مبلغ و نرخ معتبر وارد کنید",Toast.LENGTH_LONG).show();
            return;
        }
        String direction = directionSpinner.getSelectedItemPosition()==0 ? "BUY" : "SELL";
        int brokerPosition = brokerSpinner.getSelectedItemPosition();
        long brokerId = brokerPosition >= 0 && brokerPosition < brokerIds.length
                ? brokerIds[brokerPosition] : 0;
        int customerPosition = customerSpinner.getSelectedItemPosition();
        long customerId = customerPosition >= 0 && customerPosition < customerIds.length
                ? customerIds[customerPosition] : 0;
        // Preserve the profile account link even if Android has not finished rendering the spinner selection.
        long presetBrokerId=getIntent().getLongExtra("preset_broker_id",0);
        long presetCustomerId=getIntent().getLongExtra("preset_customer_id",0);
        if(presetBrokerId>0) brokerId=presetBrokerId;
        if(presetCustomerId>0) customerId=presetCustomerId;
        String date = new SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.US).format(new Date());
        String note = noteInput.getText().toString().trim();
        long id = brokerId > 0
                ? db.addBrokerExchangeTransaction(direction,brokerId,code,amount,rate,date,note,customerId)
                : db.addExchangeTransaction(direction,code,amount,rate,customerId,date,note);
        if (id > 0) {
            Toast.makeText(this,"معامله ثبت شد",Toast.LENGTH_SHORT).show();
            if (addFormOnly) { finish(); return; }
            amountInput.setText("");
            noteInput.setText("");
            loadHistory();
        } else {
            Toast.makeText(this,"ثبت معامله انجام نشد",Toast.LENGTH_LONG).show();
        }
    }

    private void loadHistory() {
        StringBuilder out = new StringBuilder();
        Cursor c = db.getReadableDatabase().rawQuery(
                "SELECT direction,currency_code,foreign_amount,exchange_rate,afn_amount,date,note " +
                "FROM exchange_transactions ORDER BY id DESC LIMIT 100",null);
        try {
            while (c.moveToNext()) {
                String type = "BUY".equals(c.getString(0)) ? "خرید ارز" : "فروش ارز";
                out.append(type).append(" — ")
                   .append(String.format(Locale.US,"%,.2f",c.getDouble(2))).append(" ")
                   .append(c.getString(1)).append("\nنرخ: ")
                   .append(String.format(Locale.US,"%,.2f",c.getDouble(3)))
                   .append(" | افغانی: ")
                   .append(String.format(Locale.US,"%,.2f",c.getDouble(4)))
                   .append("\nتاریخ: ").append(c.getString(5));
                if (c.getString(6)!=null && !c.getString(6).isEmpty())
                    out.append("\nیادداشت: ").append(c.getString(6));
                out.append("\n--------------------\n");
            }
        } finally { c.close(); }
        history.setText(out.length()==0 ? "هنوز معامله‌ای ثبت نشده است" : out.toString());
    }

    @Override protected void onResume() {
        super.onResume();
        if (!addFormOnly && history != null) loadHistory();
    }

    @Override protected void onDestroy() {
        if (db != null) db.close();
        super.onDestroy();
    }
}