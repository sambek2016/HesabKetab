package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.widget.Button;

public class SarafiActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_sarafi);

        Button btnCustomers = findViewById(R.id.btnCustomersSarafi);
        Button btnRemittances = findViewById(R.id.btnRemittancesSarafi);
        Button btnRates = findViewById(R.id.btnRatesSarafi);
        Button btnBrokers = findViewById(R.id.btnBrokersSarafi);

        btnCustomers.setOnClickListener(v ->
                startActivity(new Intent(this, CustomersActivity.class)));

        btnRemittances.setOnClickListener(v ->
                startActivity(new Intent(this, RemittanceActivity.class)));

        btnRates.setOnClickListener(v ->
                startActivity(new Intent(this, ExchangeRatesActivity.class)));

        btnBrokers.setOnClickListener(v ->
                startActivity(new Intent(this, BrokersActivity.class)));

        Button btnExchange = findViewById(R.id.btnExchangeSarafi);
        btnExchange.setOnClickListener(v ->
                startActivity(new Intent(this, ExchangeActivity.class)));

        int[] futureButtons = {
                R.id.btnPaymentsSarafi,
                R.id.btnReportsSarafi,
                R.id.btnProfitSarafi
        };
        // Other menu sections will be connected separately.

    }
}
