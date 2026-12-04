package com.example.hesabketab;

import android.app.AlertDialog;
import android.content.Intent;
import android.os.Bundle;
import android.text.InputType;
import android.widget.EditText;
import android.widget.Toast;

public class MainActivity extends BaseActivity {
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String saved=getSharedPreferences("app_security",MODE_PRIVATE).getString("pin_hash",null);
        if(saved==null || saved.isEmpty()) openApp();
        else askPin(saved);
    }
    private void askPin(String saved) {
        EditText input=new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        input.setHint("رمز ورود");
        new AlertDialog.Builder(this).setTitle("ورود به حساب کتاب").setMessage("رمز ورود را وارد کنید")
            .setView(input).setCancelable(false)
            .setPositiveButton("ورود",(d,w)->{
                if(saved.equals(AppToolsActivity.hash(input.getText().toString()))) openApp();
                else { Toast.makeText(this,"رمز اشتباه است",Toast.LENGTH_LONG).show(); askPin(saved); }
            }).setNegativeButton("خروج",(d,w)->finish()).show();
    }
    private void openApp(){startActivity(new Intent(this,SarafiActivity.class));finish();}
}