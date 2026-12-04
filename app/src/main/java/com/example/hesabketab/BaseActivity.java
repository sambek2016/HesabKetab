package com.example.hesabketab;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.Spinner;
import android.widget.SpinnerAdapter;
import android.widget.ArrayAdapter;
import android.widget.TextView;
import android.widget.RadioButton;
import android.widget.CheckBox;
import android.widget.CompoundButton;

public class BaseActivity extends Activity {
    private static final int BG = Color.rgb(5, 12, 26);
    private static final int CARD = Color.rgb(25, 57, 96);
    private static final int BLUE = Color.rgb(0, 132, 230);
    private static final int TEXT = Color.WHITE;
    private static final int MUTED = Color.rgb(225, 238, 252);
    private static final int BORDER = Color.rgb(115, 195, 250);

    @Override protected void onResume() {
        super.onResume();
        styleScreen();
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
            shape.setStroke(1, BORDER);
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
            shape.setStroke(2, BORDER);
            e.setBackground(shape);
        } else if (view instanceof Spinner) {
            Spinner s = (Spinner) view;
            GradientDrawable shape = new GradientDrawable();
            shape.setColor(CARD);
            shape.setCornerRadius(14f);
            shape.setStroke(2, BORDER);
            s.setBackground(shape);
            GradientDrawable popup = new GradientDrawable();
            popup.setColor(CARD);
            popup.setStroke(1, BORDER);
            s.setPopupBackgroundDrawable(popup);
            SpinnerAdapter adapter = s.getAdapter();
            if (adapter != null && !(adapter instanceof ContrastSpinnerAdapter)) {
                String[] values = new String[adapter.getCount()];
                for (int i = 0; i < values.length; i++) {
                    Object item = adapter.getItem(i);
                    values[i] = item == null ? "" : item.toString();
                }
                s.setAdapter(new ContrastSpinnerAdapter(this, values));
            }
        } else if (view instanceof RadioButton || view instanceof CheckBox) {
            CompoundButton choice = (CompoundButton) view;
            choice.setTextColor(TEXT);
            choice.setButtonTintList(android.content.res.ColorStateList.valueOf(BORDER));
        } else if (view instanceof TextView) {
            TextView t = (TextView) view;
            t.setTextColor(TEXT);
            t.setHintTextColor(MUTED);
            if (t.getBackground() != null) {
                GradientDrawable card = new GradientDrawable();
                card.setColor(CARD);
                card.setCornerRadius(18f);
                card.setStroke(1, Color.rgb(75, 145, 210));
                t.setBackground(card);
                t.setPadding(16, 14, 16, 14);
            }
        }
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) styleTree(group.getChildAt(i));
        }
    }

    private static class ContrastSpinnerAdapter extends ArrayAdapter<String> {
        ContrastSpinnerAdapter(Activity activity, String[] values) {
            super(activity, android.R.layout.simple_spinner_item, values);
            setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        }
        @Override public View getView(int position, View convertView, ViewGroup parent) {
            TextView t = (TextView) super.getView(position, convertView, parent);
            t.setTextColor(Color.WHITE);
            t.setTextSize(16);
            t.setPadding(14, 12, 14, 12);
            t.setBackgroundColor(CARD);
            return t;
        }
        @Override public View getDropDownView(int position, View convertView, ViewGroup parent) {
            TextView t = (TextView) super.getDropDownView(position, convertView, parent);
            t.setTextColor(Color.WHITE);
            t.setTextSize(16);
            t.setPadding(18, 14, 18, 14);
            t.setBackgroundColor(CARD);
            return t;
        }
    }
}
