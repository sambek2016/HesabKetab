package com.example.hesabketab;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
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
import com.google.android.material.button.MaterialButton;

public class BaseActivity extends Activity {
    private Typeface vazirmatnTypeface;

    private Typeface loadVazirmatn() {
        if (vazirmatnTypeface != null) return vazirmatnTypeface;
        try {
            File fontFile = new File(getCacheDir(), "Vazirmatn-Regular.ttf");
            if (!fontFile.exists()) {
                try (InputStream in = getAssets().open("Vazirmatn-Regular.ttf.base64");
                     ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[8192];
                    int count;
                    while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
                    byte[] fontBytes = Base64.decode(out.toByteArray(), Base64.DEFAULT);
                    try (FileOutputStream fileOut = new FileOutputStream(fontFile)) {
                        fileOut.write(fontBytes);
                    }
                }
            }
            vazirmatnTypeface = Typeface.createFromFile(fontFile);
        } catch (Exception ignored) {
            vazirmatnTypeface = Typeface.create("sans-serif", Typeface.NORMAL);
        }
        return vazirmatnTypeface;
    }
    protected static final int PAGE_TEAL = Color.rgb(4, 19, 36);
    protected static final int LIST_DARK = Color.rgb(3, 14, 28);
    protected static final int CARD_DARK = Color.rgb(7, 39, 70);
    protected static final int ACCENT = Color.rgb(0, 132, 245);
    protected static final int TEXT = Color.WHITE;
    protected static final int MUTED = Color.rgb(190, 211, 235);
    protected static final int BORDER = Color.rgb(35, 133, 210);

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

    private int dashboardCardColor(Object tag) {
        if ("card_cyan".equals(tag)) return Color.rgb(0, 150, 190);
        if ("card_violet".equals(tag)) return Color.rgb(105, 75, 190);
        if ("card_teal".equals(tag)) return Color.rgb(0, 130, 120);
        if ("card_indigo".equals(tag)) return Color.rgb(54, 85, 175);
        if ("card_purple".equals(tag)) return Color.rgb(132, 72, 170);
        if ("card_green".equals(tag)) return Color.rgb(27, 135, 95);
        if ("card_orange".equals(tag)) return Color.rgb(190, 105, 35);
        return Color.rgb(0, 112, 205);
    }

    protected void styleTree(View view) {
        if (view instanceof TextView) {
            TextView textView = (TextView) view;
            boolean bold = textView.getTypeface() != null && textView.getTypeface().isBold();
            textView.setTypeface(Typeface.create(loadVazirmatn(), bold ? Typeface.BOLD : Typeface.NORMAL));
        }
        if (view instanceof MaterialButton) {
            MaterialButton b = (MaterialButton) view;
            b.setTextColor(Color.WHITE);
            b.setAllCaps(false);
            b.setTextSize(15);
            b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(dashboardCardColor(b.getTag())));
            b.setCornerRadius((int) (22 * getResources().getDisplayMetrics().density));
            b.setStrokeColor(android.content.res.ColorStateList.valueOf(Color.argb(75, 210, 235, 255)));
            b.setStrokeWidth((int) getResources().getDisplayMetrics().density);
            b.setInsetTop(0);
            b.setInsetBottom(0);
            b.setElevation(3 * getResources().getDisplayMetrics().density);
            b.setPadding(12, 12, 12, 12);
            b.setGravity(android.view.Gravity.CENTER);
        } else if (view instanceof Button) {
            Button b = (Button) view;
            b.setTextColor(Color.WHITE);
            b.setAllCaps(false);
            b.setTextSize(15);
            GradientDrawable shape = new GradientDrawable();
            shape.setColor(dashboardCardColor(b.getTag()));
            shape.setCornerRadius(24f);
            shape.setStroke(1, Color.argb(90, 190, 225, 255));
            b.setBackground(shape);
            b.setPadding(12, 12, 12, 12);
            b.setGravity(android.view.Gravity.CENTER);
            b.setTextAlignment(View.TEXT_ALIGNMENT_CENTER);
            b.setMinHeight(104);
            b.setElevation(5f);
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