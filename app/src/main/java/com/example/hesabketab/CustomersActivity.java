package com.example.hesabketab;

import android.app.AlertDialog;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import java.util.Locale;

public class CustomersActivity extends BaseActivity {

    private DatabaseHelper database;
    private boolean addFormOnly = false;
    private EditText edtName, edtPhone, edtAddress;
    private LinearLayout customerList;
    private final String[] currencies = {"AFN", "USD", "PKR", "IRR", "SAR", "TRY"};

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_customers);
        database = new DatabaseHelper(this);
        addFormOnly = getIntent().getBooleanExtra("add_form_only", false);
        edtName = findViewById(R.id.edtCustomerName);
        edtPhone = findViewById(R.id.edtCustomerPhone);
        edtAddress = findViewById(R.id.edtCustomerAddress);
        customerList = findViewById(R.id.customerList);
        LinearLayout customerRoot = (LinearLayout) customerList.getParent();
        Button exportAllPdf = new Button(this);
        exportAllPdf.setText("PDF تمام حساب‌های مشتریان");
        customerRoot.addView(exportAllPdf, 7);
        exportAllPdf.setOnClickListener(v -> {
            try { AccountPdfExporter.exportAll(this, database, "customer"); }
            catch (Exception e) { Toast.makeText(this, "ساخت PDF انجام نشد: " + e.getMessage(), Toast.LENGTH_LONG).show(); }
        });
        Button btnSave = findViewById(R.id.btnSaveCustomer);
        Button btnAdd = findViewById(R.id.btnAddCustomer);
        edtName.setVisibility(addFormOnly ? View.VISIBLE : View.GONE);
        edtPhone.setVisibility(addFormOnly ? View.VISIBLE : View.GONE);
        edtAddress.setVisibility(addFormOnly ? View.VISIBLE : View.GONE);
        btnSave.setVisibility(addFormOnly ? View.VISIBLE : View.GONE);
        btnAdd.setOnClickListener(v -> startActivity(
                new Intent(this, CustomersActivity.class).putExtra("add_form_only", true)));
        if (addFormOnly) {
            exportAllPdf.setVisibility(View.GONE);
            btnAdd.setVisibility(View.GONE);
            ViewGroup parent = (ViewGroup) customerList.getParent();
            parent.getChildAt(6).setVisibility(View.GONE);
            customerList.setVisibility(View.GONE);
        }
        btnSave.setOnClickListener(v -> saveCustomer());
        loadCustomers();
    }

    private void saveCustomer() {
        String name = edtName.getText().toString().trim();
        String phone = edtPhone.getText().toString().trim();
        String address = edtAddress.getText().toString().trim();
        if (name.isEmpty()) {
            edtName.setError("نام مشتری را وارد کنید");
            return;
        }
        long result = database.addCustomer(name, phone, address);
        if (result != -1) {
            Toast.makeText(this, "مشتری با موفقیت ذخیره شد", Toast.LENGTH_SHORT).show();
            if (addFormOnly) { finish(); return; }
            edtName.setText("");
            edtPhone.setText("");
            edtAddress.setText("");
            edtName.setVisibility(View.GONE);
            edtPhone.setVisibility(View.GONE);
            edtAddress.setVisibility(View.GONE);
            findViewById(R.id.btnSaveCustomer).setVisibility(View.GONE);
            loadCustomers();
        } else {
            Toast.makeText(this, "ذخیره مشتری انجام نشد", Toast.LENGTH_SHORT).show();
        }
    }

    private GradientDrawable rounded(int color, int stroke) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(24f);
        shape.setStroke(2, stroke);
        return shape;
    }

    private void loadCustomers() {
        customerList.removeAllViews();
        customerList.setBackgroundColor(LIST_DARK);
        try (Cursor cursor = database.getAllCustomers()) {
            while (cursor.moveToNext()) {
                long id = cursor.getLong(cursor.getColumnIndexOrThrow("id"));
                String name = cursor.getString(cursor.getColumnIndexOrThrow("name"));
                String phone = cursor.getString(cursor.getColumnIndexOrThrow("phone"));
                String address = cursor.getString(cursor.getColumnIndexOrThrow("address"));

                LinearLayout card = new LinearLayout(this);
                card.setOrientation(LinearLayout.VERTICAL);
                card.setPadding(18, 16, 18, 16);
                card.setBackground(rounded(CARD_DARK, BORDER));

                TextView item = new TextView(this);
                item.setText("نام: " + name +
                        "\nشماره: " + (phone == null ? "" : phone) +
                        "\nآدرس: " + (address == null ? "" : address));
                item.setTextSize(16);
                item.setTextColor(Color.WHITE);
                item.setOnClickListener(v -> openCustomerProfile(id, name));
                card.addView(item);

                StringBuilder balanceText = new StringBuilder("بیلانس مشتری");
                boolean hasBalance = false;
                for (String currency : currencies) {
                    double balance = database.getCustomerBalance(id, currency);
                    if (Math.abs(balance) < 0.000001) continue;
                    hasBalance = true;
                    String state = balance < 0 ? "بدهکار" : "طلبکار";
                    balanceText.append("\n").append(currency).append(": ")
                            .append(String.format(Locale.US, "%,.2f", Math.abs(balance)))
                            .append(" — ").append(state);
                }
                if (!hasBalance) balanceText.append("\nبیلانس: 0 (تسویه)");
                TextView balanceView = new TextView(this);
                balanceView.setText(balanceText.toString());
                balanceView.setTextSize(16);
                balanceView.setTextColor(Color.rgb(135, 230, 190));
                balanceView.setPadding(0, 12, 0, 10);
                card.addView(balanceView);

                Button shareBalance = new Button(this);
                shareBalance.setText("اشتراک بیلانس مشتری");
                card.addView(shareBalance);
                shareBalance.setOnClickListener(v -> shareCustomerBalance(id, name));

                card.setOnClickListener(v -> openCustomerProfile(id, name));
                LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                cardParams.setMargins(12, 10, 12, 10);
                customerList.addView(card, cardParams);
            }
        }
    }

    private void openCustomerProfile(long id, String name) {
        startActivity(new Intent(this, AccountDetailsActivity.class).putExtra("account_type","customer").putExtra("account_id",id).putExtra("account_name",name));
    }

    private void shareCustomerBalance(long customerId, String name) {
        StringBuilder message = new StringBuilder("بیلانس مشتری: ").append(name).append("\n\n");
        boolean any = false;
        for (String currency : currencies) {
            double balance = database.getCustomerBalance(customerId, currency);
            if (Math.abs(balance) < 0.000001) continue;
            any = true;
            message.append(currency).append(": ")
                    .append(String.format(Locale.US, "%,.2f", Math.abs(balance)))
                    .append(" — ")
                    .append(balance < 0 ? "بدهکار" : "طلبکار")
                    .append("\n");
        }
        if (!any) message.append("بیلانس صفر است؛ حساب تسویه می‌باشد.");
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType("text/plain");
        intent.putExtra(Intent.EXTRA_TEXT, message.toString());
        startActivity(Intent.createChooser(intent, "اشتراک بیلانس مشتری"));
    }

    private void showCustomerRemittances(long customerId, String name) {
        StringBuilder text = new StringBuilder("حواله‌های مشتری: ").append(name).append("\n\n");
        boolean hasRows = false;
        try (Cursor cursor = database.getCustomerRemittances(customerId)) {
            while (cursor.moveToNext()) {
                hasRows = true;
                String direction = cursor.getString(cursor.getColumnIndexOrThrow("direction"));
                String tracking = cursor.getString(cursor.getColumnIndexOrThrow("tracking_number"));
                String sender = cursor.getString(cursor.getColumnIndexOrThrow("sender_name"));
                String receiver = cursor.getString(cursor.getColumnIndexOrThrow("receiver_name"));
                String currency = cursor.getString(cursor.getColumnIndexOrThrow("currency_code"));
                String date = cursor.getString(cursor.getColumnIndexOrThrow("date"));
                String status = cursor.getString(cursor.getColumnIndexOrThrow("status"));
                double amount = cursor.getDouble(cursor.getColumnIndexOrThrow("amount"));
                text.append("حواله: ").append(tracking).append("\n")
                        .append("نوع: ").append("INCOMING".equals(direction) ? "دریافتی" : "ارسالی").append("\n")
                        .append("فرستنده: ").append(sender).append("\n")
                        .append("گیرنده: ").append(receiver).append("\n")
                        .append("مبلغ: ").append(String.format(Locale.US, "%,.2f", amount)).append(" ").append(currency).append("\n")
                        .append("تاریخ: ").append(date).append("\n")
                        .append("وضعیت: ").append("PAID".equals(status) ? "پرداخت شده" : ("CANCELLED".equals(status) ? "لغو شده" : "در انتظار"))
                        .append("\n--------------------\n");
            }
        }
        if (!hasRows) text.append("برای این مشتری حواله‌ای ثبت نشده است.");
        new AlertDialog.Builder(this)
                .setTitle("حواله‌های مشتری")
                .setMessage(text.toString())
                .setPositiveButton("بستن", null)
                .show();
    }

    private void showCustomerLedger(long customerId, String name) {
        StringBuilder text = new StringBuilder("دفتر حساب: ").append(name).append("\n\n");
        boolean hasRows = false;
        try (Cursor cursor = database.getCustomerLedger(customerId)) {
            while (cursor.moveToNext()) {
                hasRows = true;
                String currency = cursor.getString(cursor.getColumnIndexOrThrow("currency_code"));
                String description = cursor.getString(cursor.getColumnIndexOrThrow("description"));
                String date = cursor.getString(cursor.getColumnIndexOrThrow("date"));
                double amount = cursor.getDouble(cursor.getColumnIndexOrThrow("amount"));
                text.append(date).append("\n")
                        .append(description == null ? "" : description).append("\n")
                        .append(String.format(Locale.US, "%,.2f", amount))
                        .append(" ").append(currency).append("\n\n");
            }
        }
        if (!hasRows) text.append("برای این مشتری هنوز حسابی ثبت نشده است.");
        new AlertDialog.Builder(this)
                .setTitle("دفتر حساب مشتری")
                .setMessage(text.toString())
                .setPositiveButton("بستن", null)
                .show();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (database != null && customerList != null) loadCustomers();
    }

    @Override
    protected void onDestroy() {
        if (database != null) database.close();
        super.onDestroy();
    }
}