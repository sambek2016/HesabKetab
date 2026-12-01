package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.RadioGroup;
import android.widget.Spinner;

public class MainActivity extends Activity {

    private Spinner spinnerLanguage, spinnerCurrency;
    private RadioGroup radioGroupMode;
    private Button btnStart;
    private SharedPreferences prefs;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        prefs = getSharedPreferences("HesabKetabSettings", MODE_PRIVATE);
        String savedMode = prefs.getString("USER_MODE", "");

        if (!savedMode.isEmpty()) {
            navigateToMode(savedMode);
            return;
        }

        setContentView(R.layout.activity_main);
        Button btnProducts = findViewById(R.id.btnProducts);

btnProducts.setOnClickListener(v -> {
    Intent intent = new Intent(MainActivity.this, ProductsActivity.class);
    startActivity(intent);
});
        
Button btnCustomers = findViewById(R.id.btnCustomers);

btnCustomers.setOnClickListener(v -> {
    Intent intent = new Intent(MainActivity.this, CustomersActivity.class);
    startActivity(intent);
});
        

        spinnerLanguage = findViewById(R.id.spinnerLanguage);
        spinnerCurrency = findViewById(R.id.spinnerCurrency);
        radioGroupMode = findViewById(R.id.radioGroupMode);
        btnStart = findViewById(R.id.btnStart);

        String[] languages = {"فارسی / دری", "پشتو", "English"};
        ArrayAdapter<String> langAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, languages);
        spinnerLanguage.setAdapter(langAdapter);

        String[] currencies = {"افغانی (AFN)", "دالر آمریکا (USD)", "کلدار پاکستان (PKR)", "تومان ایران (IRR)"};
        ArrayAdapter<String> currAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, currencies);
        spinnerCurrency.setAdapter(currAdapter);

        btnStart.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String selectedLang = spinnerLanguage.getSelectedItem().toString();
                String selectedCurr = spinnerCurrency.getSelectedItem().toString();
                String selectedMode = "SARAFI";

                int checkedId = radioGroupMode.getCheckedRadioButtonId();
                if (checkedId == R.id.radioDokan) {
                    selectedMode = "DOKAN";
                } else if (checkedId == R.id.radioOmdeh) {
                    selectedMode = "OMDEH";
                }

                SharedPreferences.Editor editor = prefs.edit();
                editor.putString("LANGUAGE", selectedLang);
                editor.putString("CURRENCY", selectedCurr);
                editor.putString("USER_MODE", selectedMode);
                editor.apply();

                navigateToMode(selectedMode);
            }
        });
    }

    private void navigateToMode(String mode) {
        Intent intent;
        if (mode.equals("DOKAN")) {
            intent = new Intent(MainActivity.this, DokanActivity.class);
        } else {
            intent = new Intent(MainActivity.this, SarafiActivity.class);
        }
        startActivity(intent);
        finish();
    }
}

