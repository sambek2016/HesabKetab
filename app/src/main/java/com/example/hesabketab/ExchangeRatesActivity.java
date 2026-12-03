package com.example.hesabketab;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Typeface;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import android.database.Cursor;

import java.util.Locale;

public class ExchangeRatesActivity extends BaseActivity {

    private DatabaseHelper db;

    private final String[] codes = {
            "USD", "AFN", "PKR", "IRR", "SAR", "TRY"
    };

    private final String[] names = {
            "دالر آمریکا", "افغانی", "کلدار پاکستان",
            "تومان ایران", "ریال سعودی", "لیر ترکیه"
    };

    private EditText[] buyInputs;
    private EditText[] sellInputs;
    private LinearLayout root;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        db = new DatabaseHelper(this);
        buildScreen();
        loadRates();
    }

    private int dp(int value) {
        return (int) (value * getResources()
                .getDisplayMetrics().density);
    }

    private TextView makeText(String value, int size) {
        TextView text = new TextView(this);
        text.setText(value);
        text.setTextSize(size);
        text.setTextColor(0xFF222222);
        text.setGravity(Gravity.CENTER);
        text.setPadding(dp(5), dp(8), dp(5), dp(8));
        return text;
    }

    private EditText makeInput(String hint) {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setTextSize(15);
        input.setGravity(Gravity.CENTER);
        input.setHint(hint);
        input.setInputType(
                android.text.InputType.TYPE_CLASS_NUMBER |
                android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL);
        input.setPadding(dp(5), dp(4), dp(5), dp(4));
        return input;
    }

    private void buildScreen() {

        ScrollView scroll = new ScrollView(this);

        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(14), dp(14), dp(14), dp(20));

        scroll.addView(root);
        setContentView(scroll);

        TextView title = makeText("مدیریت نرخ ارز", 23);
        title.setTypeface(null, Typeface.BOLD);
        root.addView(title);

        TextView info = makeText(
                "نرخ خرید و فروش هر ارز را به افغانی وارد کنید",
                15);
        root.addView(info);

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER);

        addHeader(header, "ارز", 1);
        addHeader(header, "نرخ خرید", 1);
        addHeader(header, "نرخ فروش", 1);

        root.addView(header);

        buyInputs = new EditText[codes.length];
        sellInputs = new EditText[codes.length];

        for (int i = 0; i < codes.length; i++) {

            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(0, dp(5), 0, dp(5));

            TextView currency = makeText(
                    codes[i] + "\n" + names[i], 13);
            row.addView(currency,
                    new LinearLayout.LayoutParams(0,
                            dp(65), 1));

            buyInputs[i] = makeInput("خرید");
            row.addView(buyInputs[i],
                    new LinearLayout.LayoutParams(0,
                            dp(55), 1));

            sellInputs[i] = makeInput("فروش");
            row.addView(sellInputs[i],
                    new LinearLayout.LayoutParams(0,
                            dp(55), 1));

            root.addView(row);

            View line = new View(this);
            line.setBackgroundColor(0xFFDDDDDD);
            root.addView(line,
                    new LinearLayout.LayoutParams(
                            -1, dp(1)));
        }

        Button saveButton = new Button(this);
        saveButton.setText("ذخیره نرخ‌ها");
        root.addView(saveButton);

        saveButton.setOnClickListener(v -> saveRates());
    }

    private void addHeader(LinearLayout row,
                           String title, int weight) {
        TextView text = makeText(title, 14);
        text.setTypeface(null, Typeface.BOLD);
        row.addView(text,
                new LinearLayout.LayoutParams(
                        0, dp(45), weight));
    }

    private void loadRates() {

        Cursor cursor = db.getAllExchangeRates();

        try {
            while (cursor.moveToNext()) {

                String code = cursor.getString(
                        cursor.getColumnIndexOrThrow(
                                "currency_code"));

                double buy = cursor.getDouble(
                        cursor.getColumnIndexOrThrow(
                                "buy_rate"));

                double sell = cursor.getDouble(
                        cursor.getColumnIndexOrThrow(
                                "sell_rate"));

                for (int i = 0; i < codes.length; i++) {
                    if (codes[i].equals(code)) {
                        buyInputs[i].setText(
                                String.valueOf(buy));
                        sellInputs[i].setText(
                                String.valueOf(sell));
                    }
                }
            }
        } finally {
            cursor.close();
        }
    }

    private void saveRates() {

        boolean allSaved = true;

        for (int i = 0; i < codes.length; i++) {

            String buyText = buyInputs[i].getText()
                    .toString().trim();

            String sellText = sellInputs[i].getText()
                    .toString().trim();

            if (buyText.isEmpty() || sellText.isEmpty()) {
                Toast.makeText(this,
                        "نرخ خرید و فروش " + codes[i] +
                                " را وارد کنید",
                        Toast.LENGTH_LONG).show();
                return;
            }

            try {
                double buy = Double.parseDouble(buyText);
                double sell = Double.parseDouble(sellText);

                boolean saved = db.saveExchangeRate(
                        codes[i], names[i], buy, sell);

                if (!saved) {
                    allSaved = false;
                    break;
                }

            } catch (NumberFormatException e) {
                Toast.makeText(this,
                        "نرخ واردشده صحیح نیست",
                        Toast.LENGTH_SHORT).show();
                return;
            }
        }

        if (allSaved) {
            Toast.makeText(this,
                    "تمام نرخ‌ها با موفقیت ذخیره شدند",
                    Toast.LENGTH_LONG).show();
        } else {
            Toast.makeText(this,
                    "ذخیره نرخ‌ها با مشکل روبه‌رو شد",
                    Toast.LENGTH_LONG).show();
        }
    }
}
