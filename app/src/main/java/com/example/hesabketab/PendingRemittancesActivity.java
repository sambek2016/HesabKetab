package com.example.hesabketab;

import android.database.Cursor;
import android.graphics.Color;
import android.os.Bundle;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Button;
import java.util.Locale;

public class PendingRemittancesActivity extends BaseActivity {
    private DatabaseHelper db;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        db = new DatabaseHelper(this);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(18, 18, 18, 18);
        root.setBackgroundColor(Color.rgb(5, 12, 26));

        Button back = new Button(this);
        back.setText("بازگشت");
        back.setOnClickListener(v -> finish());
        root.addView(back);

        TextView title = new TextView(this);
        title.setText("حواله‌های پرداخت‌نشده");
        title.setTextSize(22);
        title.setTextColor(Color.WHITE);
        title.setPadding(8, 14, 8, 14);
        root.addView(title);

        TextView content = new TextView(this);
        content.setTextSize(16);
        content.setTextColor(Color.WHITE);
        content.setPadding(12, 12, 12, 12);

        StringBuilder out = new StringBuilder();
        int count = 0;
        try (Cursor c = db.getReadableDatabase().rawQuery(
                "SELECT tracking_number,direction,sender_name,receiver_name,amount,currency_code,date " +
                "FROM remittances WHERE status='PENDING' ORDER BY date ASC,id ASC", null)) {
            while (c.moveToNext()) {
                count++;
                String direction = "INCOMING".equals(c.getString(1)) ? "دریافتی" : "ارسالی";
                out.append("نمبر حواله: ").append(c.getString(0))
                        .append("\\nنوع: حواله ").append(direction)
                        .append("\\nفرستنده: ").append(c.getString(2))
                        .append("\\nگیرنده: ").append(c.getString(3))
                        .append("\\nمبلغ: ").append(String.format(Locale.US, "%,.2f", c.getDouble(4)))
                        .append(" ").append(c.getString(5))
                        .append("\\nتاریخ: ").append(c.getString(6))
                        .append("\\nوضعیت: پرداخت‌نشده\\n------------------------------\\n");
            }
        }
        if (count == 0) out.append("هیچ حواله پرداخت‌نشده‌ای وجود ندارد.");
        else out.insert(0, "تعداد حواله‌های پرداخت‌نشده: " + count + "\\n\\n");
        content.setText(out.toString());

        ScrollView scroll = new ScrollView(this);
        scroll.addView(content);
        root.addView(scroll, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);
    }

    @Override
    protected void onDestroy() {
        if (db != null) db.close();
        super.onDestroy();
    }
}
