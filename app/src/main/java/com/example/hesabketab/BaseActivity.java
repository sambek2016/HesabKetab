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
import android.widget.LinearLayout;

public class BaseActivity extends Activity {
    protected static final int PAGE_TEAL = Color.rgb(55, 169, 163);
    protected static final int LIST_DARK = Color.rgb(8, 17, 22);
    protected static final int CARD_DARK = Color.rgb(17, 39, 45);
    protected static final int ACCENT = Color.rgb(0, 190, 174);
    protected static final int TEXT = Color.WHITE;
    protected static final int MUTED = Color.rgb(195, 211, 211);
    protected static final int BORDER = Color.rgb(71, 190, 181);

    @Override protected void onResume() {
        super.onResume();
        styleScreen();
    }

    protected void styleScreen() {
        ViewGroup content = findViewById(android.R.id.content);
        if (content == null || content.getChildCount() == 0) return;
        View root = content.getChildAt(0);
        root.setBackgroundColor(PAGE_TEAL);
        styleTree(root);
    }

    protected void styleTree(View view) {
        if (view instanceof Button) {
            Button b = (Button) view;
            b.setTextColor(Color.rgb(5, 25, 28));
            b.setAllCaps(false);
            b.setTextSize(15);
            GradientDrawable shape = new GradientDrawable();
            shape.setColor(ACCENT);
            shape.setCornerRadius(22f);
            shape.setStroke(1, Color.rgb(13, 92, 88));
            b.setBackground(shape);
            b.setPadding(18, 12, 18, 12);
        } else if (view instanceof EditText) {
            EditText e = (EditText) view;
            e.setTextColor(TEXT);
            e.setHintTextColor(MUTED);
            e.setTextSize(16);
            e.setPadding(14, 12, 14, 12);
            GradientDrawable shape = new GradientDrawable();
            shape.setColor(CARD_DARK);
            shape.setCornerRadius(16f);
            shape.setStroke(2, BORDER);
            e.setBackground(shape);
        } else if (view instanceof Spinner) {
            Spinner s = (Spinner) view;
            GradientDrawable shape = new GradientDrawable();
            shape.setColor(CARD_DARK);
            shape.setCornerRadius(14f);
            shape.setStroke(2, BORDER);
            s.setBackground(shape);
            GradientDrawable popup = new GradientDrawable();
            popup.setColor(LIST_DARK);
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
        }

        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            int id = group.getId();
            if (id != View.NO_ID) {
                try {
                    String name = getResources().getResourceEntryName(id).toLowerCase();
                    if (name.contains("list")) group.setBackgroundColor(LIST_DARK);
                } catch (Exception ignored) { }
            }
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
            t.setBackgroundColor(CARD_DARK);
            return t;
        }
        @Override public View getDropDownView(int position, View convertView, ViewGroup parent) {
            TextView t = (TextView) super.getDropDownView(position, convertView, parent);
            t.setTextColor(Color.WHITE);
            t.setTextSize(16);
            t.setPadding(18, 14, 18, 14);
            t.setBackgroundColor(LIST_DARK);
            return t;
        }
    }
}