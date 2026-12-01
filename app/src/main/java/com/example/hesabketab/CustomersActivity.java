
package com.example.hesabketab;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.database.Cursor;

public class CustomersActivity extends Activity {

    private DatabaseHelper database;
    private EditText edtName, edtPhone, edtAddress;
    private LinearLayout customerList;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_customers);

        database = new DatabaseHelper(this);

        edtName = findViewById(R.id.edtCustomerName);
        edtPhone = findViewById(R.id.edtCustomerPhone);
        edtAddress = findViewById(R.id.edtCustomerAddress);
        customerList = findViewById(R.id.customerList);

        Button btnSave = findViewById(R.id.btnSaveCustomer);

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
            Toast.makeText(this,
                    "مشتری با موفقیت ذخیره شد",
                    Toast.LENGTH_SHORT).show();

            edtName.setText("");
            edtPhone.setText("");
            edtAddress.setText("");

            loadCustomers();
        } else {
            Toast.makeText(this,
                    "ذخیره مشتری انجام نشد",
                    Toast.LENGTH_SHORT).show();
        }
    }

    private void loadCustomers() {

        customerList.removeAllViews();

        try (Cursor cursor = database.getAllCustomers()) {

            while (cursor.moveToNext()) {

                String name = cursor.getString(
                        cursor.getColumnIndexOrThrow("name"));

                String phone = cursor.getString(
                        cursor.getColumnIndexOrThrow("phone"));

                String address = cursor.getString(
                        cursor.getColumnIndexOrThrow("address"));

                TextView item = new TextView(this);

                item.setText("نام: " + name +
                        "\nشماره: " + (phone == null ? "" : phone) +
                        "\nآدرس: " + (address == null ? "" : address));

                item.setTextSize(16);
                item.setPadding(15, 15, 15, 15);

                customerList.addView(item);

                View line = new View(this);
                line.setBackgroundColor(0xFFCCCCCC);
                customerList.addView(line,
                        new LinearLayout.LayoutParams(
                                LinearLayout.LayoutParams.MATCH_PARENT, 2));
            }
        }
    }

    @Override
    protected void onDestroy() {
        database.close();
        super.onDestroy();
    }
}
