package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.widget.Button;

public class OmdehActivity extends BaseActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_omdeh);

        Button btnChange = findViewById(R.id.btnChangeModeOmdeh);

        btnChange.setOnClickListener(v -> {
            SharedPreferences prefs = getSharedPreferences(
                    "HesabKetabSettings", MODE_PRIVATE);

            prefs.edit().remove("USER_MODE").apply();

            startActivity(new Intent(this, MainActivity.class));
            finish();
        });

        Button btnCustomers = findViewById(R.id.btnCustomersOmdeh);
        Button btnProducts = findViewById(R.id.btnProductsOmdeh);

        btnCustomers.setOnClickListener(v ->
                startActivity(new Intent(this, CustomersActivity.class)));

        btnProducts.setOnClickListener(v ->
                startActivity(new Intent(this, ProductsActivity.class)));
    }
}

