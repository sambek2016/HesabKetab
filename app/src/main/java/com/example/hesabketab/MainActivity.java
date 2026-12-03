package com.example.hesabketab;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

public class MainActivity extends BaseActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Intent intent = new Intent(this, SarafiActivity.class);
        startActivity(intent);
        finish();
    }
}
