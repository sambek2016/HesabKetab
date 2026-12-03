package com.example.hesabketab;

import android.app.Activity;
import android.os.Bundle;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.database.Cursor;

public class ProductsActivity extends BaseActivity {

    private DatabaseHelper database;
    private EditText edtName, edtBarcode, edtQuantity;
    private EditText edtPurchasePrice, edtSalePrice;
    private LinearLayout productList;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_products);

        database = new DatabaseHelper(this);

        edtName = findViewById(R.id.edtProductName);
        edtBarcode = findViewById(R.id.edtProductBarcode);
        edtQuantity = findViewById(R.id.edtProductQuantity);
        edtPurchasePrice = findViewById(R.id.edtPurchasePrice);
        edtSalePrice = findViewById(R.id.edtSalePrice);
        productList = findViewById(R.id.productList);

        Button btnSave = findViewById(R.id.btnSaveProduct);
        btnSave.setOnClickListener(v -> saveProduct());

        loadProducts();
    }

    private void saveProduct() {

        String name = edtName.getText().toString().trim();
        String barcode = edtBarcode.getText().toString().trim();

        if (name.isEmpty()) {
            edtName.setError("نام کالا را وارد کنید");
            return;
        }

        try {
            double quantity = Double.parseDouble(
                    edtQuantity.getText().toString().trim());

            double purchasePrice = Double.parseDouble(
                    edtPurchasePrice.getText().toString().trim());

            double salePrice = Double.parseDouble(
                    edtSalePrice.getText().toString().trim());

            if (quantity < 0 || purchasePrice < 0 || salePrice < 0) {
                Toast.makeText(this, "مقادیر نباید منفی باشند",
                        Toast.LENGTH_SHORT).show();
                return;
            }

            long result = database.addProduct(
                    name, barcode, quantity, purchasePrice, salePrice);

            if (result != -1) {
                Toast.makeText(this, "کالا ذخیره شد",
                        Toast.LENGTH_SHORT).show();

                edtName.setText("");
                edtBarcode.setText("");
                edtQuantity.setText("");
                edtPurchasePrice.setText("");
                edtSalePrice.setText("");

                loadProducts();
            } else {
                Toast.makeText(this, "ذخیره کالا ناموفق بود",
                        Toast.LENGTH_SHORT).show();
            }

        } catch (NumberFormatException e) {
            Toast.makeText(this,
                    "تعداد و قیمت‌ها را درست وارد کنید",
                    Toast.LENGTH_SHORT).show();
        }
    }

    private void loadProducts() {

        productList.removeAllViews();

        try (Cursor cursor = database.getReadableDatabase().rawQuery(
                "SELECT * FROM products ORDER BY id DESC", null)) {

            while (cursor.moveToNext()) {

                String name = cursor.getString(
                        cursor.getColumnIndexOrThrow("name"));

                double quantity = cursor.getDouble(
                        cursor.getColumnIndexOrThrow("quantity"));

                double purchasePrice = cursor.getDouble(
                        cursor.getColumnIndexOrThrow("purchase_price"));

                double salePrice = cursor.getDouble(
                        cursor.getColumnIndexOrThrow("sale_price"));

                TextView item = new TextView(this);

                item.setText("کالا: " + name +
                        "\nموجودی: " + quantity +
                        "\nقیمت خرید: " + purchasePrice +
                        "\nقیمت فروش: " + salePrice);

                item.setTextSize(16);
                item.setPadding(15, 15, 15, 15);

                productList.addView(item);
            }
        }
    }

    @Override
    protected void onDestroy() {
        database.close();
        super.onDestroy();
    }
}
