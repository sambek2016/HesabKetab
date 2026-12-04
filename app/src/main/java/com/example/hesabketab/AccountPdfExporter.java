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
        out.append("\nتمام معاملات و سوابق با جزئیات\n");
        boolean any = false;
        android.database.sqlite.SQLiteDatabase sqlDb = db.getReadableDatabase();

        String remittanceSql = broker
                ? "SELECT tracking_number,direction,sender_name,sender_phone,receiver_name,receiver_phone," +
                  "source_city,destination_country,destination_city,amount,currency_code,payment_amount," +
                  "payment_currency_code,exchange_rate,fee,fee_currency_code,status,date,note " +
                  "FROM remittances WHERE broker_id=? AND status!='CANCELLED' ORDER BY date DESC"
                : "SELECT tracking_number,direction,sender_name,sender_phone,receiver_name,receiver_phone," +
                  "source_city,destination_country,destination_city,amount,currency_code,payment_amount," +
                  "payment_currency_code,exchange_rate,fee,fee_currency_code,status,date,note," +
                  "sender_customer_id,receiver_customer_id FROM remittances " +
                  "WHERE (sender_customer_id=? OR receiver_customer_id=?) AND status!='CANCELLED' ORDER BY date DESC";
        String[] remittanceArgs = broker ? new String[]{String.valueOf(id)}
                : new String[]{String.valueOf(id),String.valueOf(id)};
        try (Cursor c = sqlDb.rawQuery(remittanceSql, remittanceArgs)) {
            while (c.moveToNext()) {
                any = true;
                String direction = "OUTGOING".equals(c.getString(1)) ? "حواله ارسالی" : "حواله دریافتی";
                out.append("\n--- حواله ---\n");
                out.append("شماره حواله: ").append(safe(c.getString(0))).append("\n");
                out.append("نوع: ").append(direction).append("\n");
                out.append("فرستنده: ").append(safe(c.getString(2)));
                if (!safe(c.getString(3)).isEmpty()) out.append(" | تماس: ").append(c.getString(3));
                out.append("\nگیرنده: ").append(safe(c.getString(4)));
                if (!safe(c.getString(5)).isEmpty()) out.append(" | تماس: ").append(c.getString(5));
                out.append("\nاز شهر/کشور: ").append(safe(c.getString(6)));
                if (!safe(c.getString(7)).isEmpty()) out.append(" | کشور مقصد: ").append(c.getString(7));
                out.append("\nشهر مقصد: ").append(safe(c.getString(8)));
                out.append("\nمبلغ حواله: ").append(money(c.getDouble(9))).append(" ").append(safe(c.getString(10)));
                out.append("\nمبلغ پرداختی: ").append(money(c.getDouble(11))).append(" ").append(safe(c.getString(12)));
                out.append("\nنرخ: ").append(money(c.getDouble(13)));
                out.append("\nکارمزد: ").append(money(c.getDouble(14))).append(" ").append(safe(c.getString(15)));
                out.append("\nوضعیت: ").append(safe(c.getString(16)));
                out.append("\nتاریخ: ").append(safe(c.getString(17)));
                if (!safe(c.getString(18)).trim().isEmpty()) out.append("\nیادداشت: ").append(c.getString(18));
                if (!broker) out.append("\nارتباط این حساب: ").append(c.getLong(19)==id ? "فرستنده" : "گیرنده");
                out.append("\n");
            }
        }

        String paymentSql = broker
                ? "SELECT p.type,p.amount,p.currency_code,p.date,p.note,c.name " +
                  "FROM payments p LEFT JOIN customers c ON c.id=p.customer_id WHERE p.broker_id=? ORDER BY p.date DESC"
                : "SELECT p.type,p.amount,p.currency_code,p.date,p.note,b.name " +
                  "FROM payments p LEFT JOIN brokers b ON b.id=p.broker_id WHERE p.customer_id=? ORDER BY p.date DESC";
        try (Cursor c = sqlDb.rawQuery(paymentSql,new String[]{String.valueOf(id)})) {
            while (c.moveToNext()) {
                any = true;
                out.append("\n--- دریافت / پرداخت ---\n");
                out.append("نوع: ").append("RECEIVE".equals(c.getString(0)) ? "دریافت پول" : "پرداخت پول").append("\n");
                out.append("مبلغ: ").append(money(c.getDouble(1))).append(" ").append(safe(c.getString(2))).append("\n");
                out.append(broker ? "مشتری مرتبط: " : "صراف مرتبط: ").append(safe(c.getString(5)).isEmpty() ? "ندارد" : c.getString(5)).append("\n");
                out.append("تاریخ: ").append(safe(c.getString(3)));
                if (!safe(c.getString(4)).trim().isEmpty()) out.append("\nتوضیحات: ").append(c.getString(4));
                out.append("\n");
            }
        }

        String exchangeSql = broker
                ? "SELECT e.direction,e.currency_code,e.foreign_amount,e.exchange_rate,e.afn_amount,e.date,e.note,c.name " +
                  "FROM broker_exchange_ledger l JOIN exchange_transactions e ON e.id=l.exchange_transaction_id " +
                  "LEFT JOIN customers c ON c.id=e.customer_id WHERE l.broker_id=? ORDER BY e.date DESC"
                : "SELECT e.direction,e.currency_code,e.foreign_amount,e.exchange_rate,e.afn_amount,e.date,e.note,b.name " +
                  "FROM exchange_transactions e LEFT JOIN broker_exchange_ledger l ON l.exchange_transaction_id=e.id " +
                  "LEFT JOIN brokers b ON b.id=l.broker_id WHERE e.customer_id=? ORDER BY e.date DESC";
        try (Cursor c = sqlDb.rawQuery(exchangeSql,new String[]{String.valueOf(id)})) {
            while (c.moveToNext()) {
                any = true;
                out.append("\n--- خرید و فروش ارز ---\n");
                out.append("نوع معامله: ").append("BUY".equals(c.getString(0)) ? "خرید ارز" : "فروش ارز").append("\n");
                out.append("مقدار ارز: ").append(money(c.getDouble(2))).append(" ").append(safe(c.getString(1))).append("\n");
                out.append("نرخ تبدیل: ").append(money(c.getDouble(3))).append("\n");
                out.append("معادل افغانی: ").append(money(c.getDouble(4))).append(" AFN\n");
                out.append(broker ? "مشتری مرتبط: " : "صراف مرتبط: ").append(safe(c.getString(7)).isEmpty() ? "ندارد" : c.getString(7)).append("\n");
                out.append("تاریخ: ").append(safe(c.getString(5)));
                if (!safe(c.getString(6)).trim().isEmpty()) out.append("\nیادداشت: ").append(c.getString(6));
                out.append("\n");
            }
        }
        if (!any) out.append("هنوز معامله‌ای ثبت نشده است.\n");
    }

    private static String money(double value) {
        return String.format(Locale.US, "%,.2f", value);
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