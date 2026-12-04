package com.example.hesabketab;

import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextDirectionHeuristics;
import android.text.TextPaint;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Locale;

public final class AccountPdfExporter {
    private static final String[] CURRENCIES = {"AFN","USD","PKR","IRR","SAR","TRY"};
    private AccountPdfExporter() {}

    public static void exportOne(Context context, DatabaseHelper db, String type, long id, String name) throws Exception {
        StringBuilder report = new StringBuilder();
        boolean broker = "broker".equals(type);
        report.append(broker ? "گزارش حساب صراف" : "گزارش حساب مشتری").append("\n");
        report.append("نام: ").append(safe(name)).append("\n");
        appendContact(report, db, broker, id);
        appendBalances(report, db, broker, id);
        appendHistory(report, db, broker, id);
        share(context, createPdf(context, report.toString(), (broker ? "Broker_" : "Customer_") + id));
    }

    public static void exportAll(Context context, DatabaseHelper db, String type) throws Exception {
        boolean broker = "broker".equals(type);
        StringBuilder report = new StringBuilder();
        report.append(broker ? "گزارش تمام صراف‌ها" : "گزارش تمام مشتریان").append("\n");
        Cursor accounts = broker ? db.getAllBrokers() : db.getAllCustomers();
        try {
            while (accounts.moveToNext()) {
                long id = accounts.getLong(accounts.getColumnIndexOrThrow("id"));
                String name = accounts.getString(accounts.getColumnIndexOrThrow("name"));
                report.append("\n\n========================================\n");
                report.append(broker ? "حساب صراف" : "حساب مشتری").append("\n");
                report.append("نام: ").append(safe(name)).append("\n");
                appendContact(report, db, broker, id);
                appendBalances(report, db, broker, id);
                appendHistory(report, db, broker, id);
            }
        } finally { accounts.close(); }
        share(context, createPdf(context, report.toString(), broker ? "All_Brokers" : "All_Customers"));
    }

    private static void appendContact(StringBuilder out, DatabaseHelper db, boolean broker, long id) {
        String table = broker ? "brokers" : "customers";
        try (Cursor c = db.getReadableDatabase().rawQuery("SELECT phone,address FROM " + table + " WHERE id=?", new String[]{String.valueOf(id)})) {
            if (c.moveToFirst()) {
                out.append("شماره تماس: ").append(safe(c.getString(0))).append("\n");
                out.append("آدرس: ").append(safe(c.getString(1))).append("\n");
            }
        }
    }

    private static void appendBalances(StringBuilder out, DatabaseHelper db, boolean broker, long id) {
        out.append("\nبیلانس حساب\n");
        boolean any = false;
        for (String currency : CURRENCIES) {
            double value = broker ? db.getBrokerBalance(id, currency) : db.getCustomerBalance(id, currency);
            if (Math.abs(value) < 0.000001) continue;
            any = true;
            String state = broker ? (value > 0 ? "طلب از صراف" : "بدهی به صراف")
                    : (value < 0 ? "طلب از مشتری" : "بدهی به مشتری");
            out.append(currency).append(": ").append(String.format(Locale.US, "%,.2f", Math.abs(value)))
                    .append(" — ").append(state).append("\n");
        }
        if (!any) out.append("0 (تسویه)\n");
    }

    private static void appendHistory(StringBuilder out, DatabaseHelper db, boolean broker, long id) {
        out.append("\nتمام معاملات و سوابق\n");
        boolean any = false;
        if (broker) {
            String sql = "SELECT date,description,currency_code,amount,'حواله' kind FROM broker_ledger WHERE broker_id=? " +
                    "UNION ALL SELECT date,description,currency_code,amount,'دریافت/پرداخت' FROM broker_payment_ledger WHERE broker_id=? " +
                    "UNION ALL SELECT date,description,currency_code,amount,'معامله ارز' FROM broker_exchange_ledger WHERE broker_id=? ORDER BY date DESC";
            try (Cursor c = db.getReadableDatabase().rawQuery(sql, new String[]{""+id,""+id,""+id})) {
                while (c.moveToNext()) {
                    any = true;
                    out.append(c.getString(0)).append(" | ").append(c.getString(4)).append("\n")
                       .append(safe(c.getString(1))).append("\n")
                       .append(String.format(Locale.US, "%,.2f", c.getDouble(3))).append(" ").append(c.getString(2)).append("\n\n");
                }
            }
        } else {
            try (Cursor c = db.getCustomerLedger(id)) {
                while (c.moveToNext()) {
                    any = true;
                    out.append(c.getString(c.getColumnIndexOrThrow("date"))).append("\n")
                       .append(safe(c.getString(c.getColumnIndexOrThrow("description")))).append("\n")
                       .append(String.format(Locale.US, "%,.2f", c.getDouble(c.getColumnIndexOrThrow("amount"))))
                       .append(" ").append(c.getString(c.getColumnIndexOrThrow("currency_code"))).append("\n\n");
                }
            }
        }
        if (!any) out.append("هنوز معامله‌ای ثبت نشده است.\n");
    }

    private static String safe(String value) { return value == null ? "" : value; }

    private static File createPdf(Context context, String content, String fileName) throws Exception {
        PdfDocument document = new PdfDocument();
        final int pageWidth = 595, pageHeight = 842, margin = 42, usableWidth = pageWidth - margin * 2;
        TextPaint paint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(Color.BLACK);
        paint.setTextSize(12f);
        paint.setTypeface(android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.NORMAL));
        Paint heading = new Paint(Paint.ANTI_ALIAS_FLAG);
        heading.setColor(Color.rgb(15, 65, 115));
        heading.setTextSize(17f);
        int pageNumber = 0;
        PdfDocument.Page page = null;
        Canvas canvas = null;
        int y = margin;
        String[] paragraphs = content.split("\\n", -1);
        try {
            for (String paragraph : paragraphs) {
                StaticLayout layout = StaticLayout.Builder.obtain(paragraph, 0, paragraph.length(), paint, usableWidth)
                        .setAlignment(Layout.Alignment.ALIGN_OPPOSITE)
                        .setTextDirection(TextDirectionHeuristics.RTL)
                        .setIncludePad(false).setLineSpacing(3f, 1f).build();
                int lineHeight = Math.max(18, layout.getHeight());
                if (page == null || y + lineHeight > pageHeight - margin) {
                    if (page != null) document.finishPage(page);
                    pageNumber++;
                    page = document.startPage(new PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNumber).create());
                    canvas = page.getCanvas();
                    canvas.drawColor(Color.WHITE);
                    canvas.drawText("حساب کتاب", pageWidth - margin, 27, heading);
                    y = margin + 12;
                }
                canvas.save();
                canvas.translate(margin, y);
                layout.draw(canvas);
                canvas.restore();
                y += lineHeight + 3;
            }
            if (page != null) document.finishPage(page);
            File folder = new File(context.getCacheDir(), "pdf_exports");
            if (!folder.exists() && !folder.mkdirs()) throw new Exception("ساخت فایل PDF ممکن نشد");
            File file = new File(folder, fileName + "_" + System.currentTimeMillis() + ".pdf");
            try (FileOutputStream output = new FileOutputStream(file)) { document.writeTo(output); }
            return file;
        } finally { document.close(); }
    }

    private static void share(Context context, File file) {
        Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", file);
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType("application/pdf");
        intent.putExtra(Intent.EXTRA_STREAM, uri);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        context.startActivity(Intent.createChooser(intent, "اشتراک فایل PDF"));
    }
}