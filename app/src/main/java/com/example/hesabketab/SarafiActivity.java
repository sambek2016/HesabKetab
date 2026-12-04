package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.widget.Button;
import android.view.View;

public class SarafiActivity extends BaseActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_sarafi);
        getWindow().getDecorView().setLayoutDirection(View.LAYOUT_DIRECTION_RTL);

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

        Button btnPayments = findViewById(R.id.btnPaymentsSarafi);
        btnPayments.setOnClickListener(v ->
                startActivity(new Intent(this, PaymentsActivity.class)));

        Button btnReports = findViewById(R.id.btnReportsSarafi);
        btnReports.setOnClickListener(v ->
                startActivity(new Intent(this, ReportsActivity.class)));

        Button tools = findViewById(R.id.btnAppTools);
        tools.setOnClickListener(v -> startActivity(new Intent(this, AppToolsActivity.class)));

        Button btnProfit = findViewById(R.id.btnProfitSarafi);
        btnProfit.setOnClickListener(v -> {
            Intent intent = new Intent(this, ReportsActivity.class);
            intent.putExtra("show_balance", true);
            startActivity(intent);
        });
    }
}
