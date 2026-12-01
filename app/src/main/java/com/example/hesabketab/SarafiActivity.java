
package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.widget.Button;

public class SarafiActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_sarafi);

        Button btnChange = findViewById(R.id.btnChangeModeSarafi);
        Button btnCustomers = findViewById(R.id.btnCustomersSarafi);
        Button btnProducts = findViewById(R.id.btnProductsSarafi);

        btnChange.setOnClickListener(v -> {
            SharedPreferences prefs = getSharedPreferences(
                    "HesabKetabSettings", MODE_PRIVATE);

            prefs.edit().remove("USER_MODE").apply();

            startActivity(new Intent(this, MainActivity.class));
            finish();
        });

        btnCustomers.setOnClickListener(v ->
                startActivity(new Intent(this, CustomersActivity.class)));

        btnProducts.setOnClickListener(v ->
                startActivity(new Intent(this, ProductsActivity.class)));
    }
}
