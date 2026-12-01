package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.widget.Button;
import android.widget.Toast;

public class SarafiActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_sarafi);

        Button btnCustomers = findViewById(R.id.btnCustomersSarafi);
        Button btnRemittances = findViewById(R.id.btnRemittancesSarafi);

        btnCustomers.setOnClickListener(v ->
                startActivity(new Intent(this, CustomersActivity.class)));

        btnRemittances.setOnClickListener(v ->
                Toast.makeText(this,
                        "بخش حواله در مرحله بعد فعال می‌شود",
                        Toast.LENGTH_SHORT).show());

        int[] futureButtons = {
                R.id.btnExchangeSarafi,
                R.id.btnRatesSarafi,
                R.id.btnPaymentsSarafi,
                R.id.btnReportsSarafi,
                R.id.btnProfitSarafi
        };

        for (int id : futureButtons) {
            Button button = findViewById(id);
            button.setOnClickListener(v ->
                    Toast.makeText(this,
                            "این بخش در مرحله بعد فعال می‌شود",
                            Toast.LENGTH_SHORT).show());
        }
    }
}
