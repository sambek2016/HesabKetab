package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;

public class SarafiActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_sarafi);

        Button btnChange = findViewById(R.id.btnChangeModeSarafi);
        btnChange.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                SharedPreferences prefs = getSharedPreferences("HesabKetabSettings", MODE_PRIVATE);
                prefs.edit().remove("USER_MODE").apply();
                startActivity(new Intent(SarafiActivity.this, MainActivity.class));
                finish();
            }
        });
    }
}
