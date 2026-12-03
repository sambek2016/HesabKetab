package com.example.hesabketab;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.Spinner;
import android.widget.TextView;

public class BaseActivity extends Activity {
    private static final int BG = Color.rgb(7, 19, 38);
    private static final int CARD = Color.rgb(21, 52, 95);
    private static final int BLUE = Color.rgb(22, 119, 210);
    private static final int TEXT = Color.rgb(235, 243, 255);
    private static final int MUTED = Color.rgb(173, 198, 228);

    @Override protected void onResume() {
        super.onResume();
        styleScreen();
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) styleScreen();
    }

    private void styleScreen() {
        ViewGroup content = findViewById(android.R.id.content);
        if (content == null || content.getChildCount() == 0) return;
        View root = content.getChildAt(0);
        root.setBackgroundColor(BG);
        styleTree(root);
    }

    private void styleTree(View view) {
        if (view instanceof Button) {
            Button b = (Button) view;
            b.setTextColor(Color.WHITE);
            b.setAllCaps(false);
            b.setTextSize(15);
            GradientDrawable shape = new GradientDrawable();
            shape.setColor(BLUE);
            shape.setCornerRadius(22f);
            b.setBackground(shape);
            b.setPadding(18, 12, 18, 12);
        } else if (view instanceof EditText) {
            EditText e = (EditText) view;
            e.setTextColor(TEXT);
            e.setHintTextColor(MUTED);
            e.setTextSize(16);
            e.setPadding(14, 12, 14, 12);
            GradientDrawable shape = new GradientDrawable();
            shape.setColor(CARD);
            shape.setCornerRadius(16f);
            shape.setStroke(1, Color.rgb(64, 112, 170));
            e.setBackground(shape);
        } else if (view instanceof Spinner) {
            Spinner s = (Spinner) view;
            GradientDrawable shape = new GradientDrawable();
            shape.setColor(CARD);
            shape.setCornerRadius(14f);
            shape.setStroke(1, Color.rgb(64, 112, 170));
            s.setBackground(shape);
        } else if (view instanceof TextView) {
            TextView t = (TextView) view;
            t.setTextColor(TEXT);
            if (t.getBackground() != null) {
                GradientDrawable card = new GradientDrawable();
                card.setColor(CARD);
                card.setCornerRadius(18f);
                card.setStroke(1, Color.rgb(36, 77, 128));
                t.setBackground(card);
                t.setPadding(16, 14, 16, 14);
            }
        }
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) styleTree(group.getChildAt(i));
        }
    }
}
