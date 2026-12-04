package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.database.Cursor;
import android.graphics.Color;
import android.view.View;
import android.view.ViewGroup;
import android.widget.*;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;

public class PaymentsActivity extends BaseActivity {
    private DatabaseHelper db;
    private Spinner typeSpinner, currencySpinner, customerSpinner, brokerSpinner;
    private EditText amountInput, noteInput;
    private LinearLayout root, formLayout, listLayout;
    private Button plusButton;
    private boolean addFormOnly;
    private final ArrayList<Long> customerIds = new ArrayList<>();
    private final ArrayList<Long> brokerIds = new ArrayList<>();

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        db = new DatabaseHelper(this);
        addFormOnly = getIntent().getBooleanExtra("add_form_only", false);
        ScrollView scroll = new ScrollView(this);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(20,20,20,20);
        root.setBackgroundColor(LIST_DARK);
        scroll.addView(root);
        setContentView(scroll);

        TextView title = new TextView(this);
        title.setText("مدیریت دریافت و پرداخت");
        title.setTextSize(22);
        title.setTextColor(Color.WHITE);
        title.setPadding(12, 12, 12, 12);
        title.setBackgroundColor(CARD_DARK);
        root.addView(title);

        plusButton = new Button(this);
        plusButton.setText("+");
        plusButton.setTextSize(24);
        root.addView(plusButton);
        plusButton.setOnClickListener(v -> startActivity(
                new Intent(this, PaymentsActivity.class).putExtra("add_form_only", true)));

        formLayout = new LinearLayout(this);
        formLayout.setOrientation(LinearLayout.VERTICAL);
        root.addView(formLayout);
        formLayout.setVisibility(View.GONE);
        buildForm();

        TextView listTitle = new TextView(this);
        listTitle.setText("فهرست دریافت‌ها و پرداخت‌ها");
        listTitle.setTextSize(19);
        listTitle.setTextColor(Color.WHITE);
        listTitle.setPadding(12, 12, 12, 12);
        listTitle.setBackgroundColor(CARD_DARK);
        root.addView(listTitle);
        LinearLayout filters = new LinearLayout(this);
        filters.setOrientation(LinearLayout.HORIZONTAL);
        filters.setGravity(android.view.Gravity.CENTER);
        String[] filterNames = {"همه", "دریافت‌ها", "پرداخت‌ها"};
        String[] filterValues = {"ALL", "RECEIVE", "PAY"};
        for (int i = 0; i < filterNames.length; i++) {
            final String value = filterValues[i];
            Button filter = new Button(this);
            filter.setText(filterNames[i]);
            filter.setTextSize(13);
            LinearLayout.LayoutParams fp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
            fp.setMargins(4, 8, 4, 8);
            filters.addView(filter, fp);
            filter.setOnClickListener(v -> applyFilter(value));
        }
        root.addView(filters);
        listLayout = new LinearLayout(this);
        listLayout.setOrientation(LinearLayout.VERTICAL);
        listLayout.setPadding(8, 8, 8, 8);
        listLayout.setBackgroundColor(LIST_DARK);
        root.addView(listLayout);
        loadPayments();

        if (addFormOnly) {
            plusButton.setVisibility(View.GONE);
            listTitle.setVisibility(View.GONE);
            listLayout.setVisibility(View.GONE);
            formLayout.setVisibility(View.VISIBLE);
        }
    }

    private void buildForm() {
        TextView heading = new TextView(this);
        heading.setText("ثبت دریافت یا پرداخت");
        heading.setTextSize(20);
        formLayout.addView(heading);
        typeSpinner = addSpinner(formLayout, new String[]{"دریافت پول","پرداخت پول"});
        currencySpinner = addSpinner(formLayout, new String[]{"AFN","USD","PKR","IRR","SAR","TRY"});
        customerSpinner = addSpinner(formLayout, new String[]{"بدون انتخاب مشتری"});
        loadCustomers();
        brokerSpinner = addSpinner(formLayout, new String[]{"بدون انتخاب صراف"});
        loadBrokers();
        String presetType=getIntent().getStringExtra("preset_payment_type");
        if ("PAY".equals(presetType)) typeSpinner.setSelection(1);
        amountInput = addInput(formLayout, "مبلغ");
        amountInput.setInputType(8194);
        noteInput = addInput(formLayout, "توضیحات (اختیاری)");
        Button save = new Button(this);
        save.setText("ثبت دریافت / پرداخت");
        formLayout.addView(save);
        save.setOnClickListener(v -> savePayment());
        Button cancel = new Button(this);
        cancel.setText("بازگشت");
        formLayout.addView(cancel);
        cancel.setOnClickListener(v -> finish());
        TextView hint = new TextView(this);
        hint.setText("دریافت: پولی که می‌گیرید. پرداخت: پولی که می‌دهید.");
        formLayout.addView(hint);
    }

    private Spinner addSpinner(LinearLayout parent, String[] items) {
        Spinner spinner = new Spinner(this);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, items);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinner.setAdapter(adapter);
        parent.addView(spinner, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return spinner;
    }
    private EditText addInput(LinearLayout parent, String hint) {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setHint(hint);
        parent.addView(input);
        return input;
    }
    private void loadCustomers() {
        customerIds.clear(); customerIds.add(0L);
        ArrayList<String> names = new ArrayList<>(); names.add("بدون انتخاب مشتری");
        try (Cursor c=db.getAllCustomers()) {
            while(c.moveToNext()) { customerIds.add(c.getLong(c.getColumnIndexOrThrow("id"))); names.add(c.getString(c.getColumnIndexOrThrow("name"))); }
        }
        long presetId = getIntent().getLongExtra("preset_customer_id", 0);
        ensurePresetAccount(customerIds, names, presetId, getIntent().getStringExtra("preset_account_name"));
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, names);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        customerSpinner.setAdapter(adapter);
        selectId(customerSpinner, customerIds, presetId);
    }
    private void loadBrokers() {
        brokerIds.clear(); brokerIds.add(0L);
        ArrayList<String> names = new ArrayList<>(); names.add("بدون انتخاب صراف");
        try (Cursor c=db.getAllBrokers()) {
            while(c.moveToNext()) { brokerIds.add(c.getLong(c.getColumnIndexOrThrow("id"))); names.add(c.getString(c.getColumnIndexOrThrow("name"))); }
        }
        long presetId = getIntent().getLongExtra("preset_broker_id", 0);
        ensurePresetAccount(brokerIds, names, presetId, getIntent().getStringExtra("preset_account_name"));
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, names);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        brokerSpinner.setAdapter(adapter);
        selectId(brokerSpinner, brokerIds, presetId);
    }
    private void ensurePresetAccount(ArrayList<Long> ids, ArrayList<String> names, long id, String presetName) {
        if (id <= 0) return;
        for (Long existing : ids) if (existing != null && existing.longValue() == id) return;
        if (presetName != null && !presetName.trim().isEmpty()) {
            ids.add(id);
            names.add(presetName.trim());
        }
    }
    private void selectId(Spinner spinner, ArrayList<Long> ids, long id) {
        if (id <= 0) return;
        for (int i = 0; i < ids.size(); i++) {
            if (ids.get(i) != null && ids.get(i).longValue() == id) {
                final int position = i;
                spinner.post(() -> spinner.setSelection(position));
                return;
            }
        }
    }
    private void savePayment() {
        String raw=amountInput.getText().toString().trim().replace(",","");
        double amount;
        try { amount=Double.parseDouble(raw); } catch(Exception e) { amount=0; }
        if(amount<=0) { amountInput.setError("مبلغ درست وارد کنید"); return; }
        String type=typeSpinner.getSelectedItemPosition()==0?"RECEIVE":"PAY";
        String currency=currencySpinner.getSelectedItem().toString();
        long customerId=customerIds.get(customerSpinner.getSelectedItemPosition());
        long brokerId=brokerIds.get(brokerSpinner.getSelectedItemPosition());
        // When launched from an account profile, always bind the transaction to that exact account.
        long presetCustomerId=getIntent().getLongExtra("preset_customer_id",0);
        long presetBrokerId=getIntent().getLongExtra("preset_broker_id",0);
        if(presetCustomerId>0) customerId=presetCustomerId;
        if(presetBrokerId>0) brokerId=presetBrokerId;
        String date=new SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.US).format(new Date());
        long id=db.addPayment(customerId,brokerId,0,type,amount,currency,date,noteInput.getText().toString().trim());
        if(id>0) {
            Toast.makeText(this,"با موفقیت ثبت شد",Toast.LENGTH_SHORT).show();
            if(addFormOnly) { finish(); return; }
            amountInput.setText(""); noteInput.setText(""); loadPayments();
        } else Toast.makeText(this,"ثبت انجام نشد",Toast.LENGTH_SHORT).show();
    }
    private void loadPayments() {
        listLayout.removeAllViews();
        String sql="SELECT p.*,c.name AS customer_name,b.name AS broker_name FROM payments p " +
                "LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN brokers b ON b.id=p.broker_id ORDER BY p.id DESC";
        try(Cursor c=db.getReadableDatabase().rawQuery(sql,null)) {
            if(!c.moveToFirst()) {
                TextView empty=new TextView(this); empty.setText("هنوز دریافت یا پرداختی ثبت نشده است"); empty.setTextColor(Color.WHITE); empty.setTextSize(17); empty.setPadding(20,24,20,24); listLayout.addView(empty); return;
            }
            do {
                String type="RECEIVE".equals(c.getString(c.getColumnIndexOrThrow("type")))? "دریافت پول":"پرداخت پول";
                double amount=c.getDouble(c.getColumnIndexOrThrow("amount"));
                String currency=c.getString(c.getColumnIndexOrThrow("currency_code"));
                String date=c.getString(c.getColumnIndexOrThrow("date"));
                String note=c.getString(c.getColumnIndexOrThrow("note"));
                String customer=c.getString(c.getColumnIndexOrThrow("customer_name"));
                String brokerName=c.getString(c.getColumnIndexOrThrow("broker_name"));
                TextView item=new TextView(this);
                item.setText(type+"\nمبلغ: "+String.format(Locale.US,"%,.2f",amount)+" "+currency+
                        "\nمشتری: "+(customer==null?"—":customer)+"\nصراف: "+(brokerName==null?"—":brokerName)+
                        "\nتاریخ: "+date+(note==null||note.trim().isEmpty()?"":"\nتوضیحات: "+note));
                item.setTextSize(16);
                item.setTextColor(Color.WHITE);
                item.setPadding(18,18,18,18);
                item.setTag("RECEIVE".equals(c.getString(c.getColumnIndexOrThrow("type"))) ? "RECEIVE" : "PAY");
                android.graphics.drawable.GradientDrawable card = new android.graphics.drawable.GradientDrawable();
                card.setColor(CARD_DARK);
                card.setCornerRadius(22f);
                card.setStroke(2, BORDER);
                item.setBackground(card);
                LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT);
                params.setMargins(0,8,0,8); listLayout.addView(item,params);
            } while(c.moveToNext());
        } catch(Exception e) {
            TextView error=new TextView(this); error.setText("خطا در نمایش فهرست: "+e.getMessage()); listLayout.addView(error);
        }
    }
    private void applyFilter(String type) {
        if (listLayout == null) return;
        for (int i = 0; i < listLayout.getChildCount(); i++) {
            View item = listLayout.getChildAt(i);
            Object tag = item.getTag();
            item.setVisibility("ALL".equals(type) || type.equals(tag) || tag == null
                    ? View.VISIBLE : View.GONE);
        }
    }

    @Override protected void onResume() { super.onResume(); if(!addFormOnly && db!=null && listLayout!=null) loadPayments(); }
    @Override protected void onDestroy() { if(db!=null) db.close(); super.onDestroy(); }
}
