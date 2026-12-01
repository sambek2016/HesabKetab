
package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.RadioGroup;
import android.widget.Spinner;

public class MainActivity extends Activity {

    private Spinner spinnerLanguage;
    private Spinner spinnerCurrency;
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

        spinnerLanguage = findViewById(R.id.spinnerLanguage);
        spinnerCurrency = findViewById(R.id.spinnerCurrency);
        radioGroupMode = findViewById(R.id.radioGroupMode);
        btnStart = findViewById(R.id.btnStart);

        String[] languages = {
                "فارسی / دری", "پشتو", "English"
        };

        ArrayAdapter<String> langAdapter = new ArrayAdapter<>(
                this,
                android.R.layout.simple_spinner_dropdown_item,
                languages
        );
        spinnerLanguage.setAdapter(langAdapter);

        String[] currencies = {
                "افغانی (AFN)",
                "دالر آمریکا (USD)",
                "کلدار پاکستان (PKR)",
                "تومان ایران (IRR)"
        };

        ArrayAdapter<String> currAdapter = new ArrayAdapter<>(
                this,
                android.R.layout.simple_spinner_dropdown_item,
                currencies
        );
        spinnerCurrency.setAdapter(currAdapter);

        btnStart.setOnClickListener(v -> {

            String selectedLang =
                    spinnerLanguage.getSelectedItem().toString();

            String selectedCurr =
                    spinnerCurrency.getSelectedItem().toString();

            String selectedMode = "SARAFI";

            int checkedId =
                    radioGroupMode.getCheckedRadioButtonId();

            if (checkedId == R.id.radioDokan) {
                selectedMode = "DOKAN";
            } else if (checkedId == R.id.radioOmdeh) {
                selectedMode = "OMDEH";
            }

            prefs.edit()
                    .putString("LANGUAGE", selectedLang)
                    .putString("CURRENCY", selectedCurr)
                    .putString("USER_MODE", selectedMode)
                    .apply();

            navigateToMode(selectedMode);
        });
    }

    private void navigateToMode(String mode) {

        Intent intent;

        if (mode.equals("DOKAN")) {
            intent = new Intent(this, DokanActivity.class);

        } else if (mode.equals("OMDEH")) {
            intent = new Intent(this, OmdehActivity.class);

        } else {
            intent = new Intent(this, SarafiActivity.class);
        }

        startActivity(intent);
        finish();
    }
}
