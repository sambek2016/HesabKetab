package com.example.hesabketab;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

public class DatabaseHelper extends SQLiteOpenHelper {

    private static final String DATABASE_NAME = "HesabKetab.db";
    private static final int DATABASE_VERSION = 4;

    public DatabaseHelper(Context context) {
        super(context, DATABASE_NAME, null, DATABASE_VERSION);
    }

    @Override
    public void onConfigure(SQLiteDatabase db) {
        super.onConfigure(db);
        db.setForeignKeyConstraintsEnabled(true);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {

        db.execSQL("CREATE TABLE customers (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "name TEXT NOT NULL," +
                "phone TEXT," +
                "address TEXT," +
                "created_at TEXT DEFAULT CURRENT_TIMESTAMP)");

        db.execSQL("CREATE TABLE products (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "name TEXT NOT NULL," +
                "barcode TEXT," +
                "quantity REAL DEFAULT 0," +
                "purchase_price REAL DEFAULT 0," +
                "sale_price REAL DEFAULT 0)");

        db.execSQL("CREATE TABLE account_transactions (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "type TEXT NOT NULL," +
                "mode TEXT NOT NULL," +
                "customer_id INTEGER," +
                "total_amount REAL NOT NULL," +
                "paid_amount REAL DEFAULT 0," +
                "date TEXT NOT NULL," +
                "note TEXT," +
                "FOREIGN KEY(customer_id) REFERENCES customers(id))");

        db.execSQL("CREATE TABLE transaction_items (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "transaction_id INTEGER NOT NULL," +
                "product_id INTEGER NOT NULL," +
                "quantity REAL NOT NULL," +
                "price REAL NOT NULL," +
                "total REAL NOT NULL," +
                "FOREIGN KEY(transaction_id) REFERENCES account_transactions(id)," +
                "FOREIGN KEY(product_id) REFERENCES products(id))");

        db.execSQL("CREATE TABLE payments (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "customer_id INTEGER," +
                "transaction_id INTEGER," +
                "type TEXT NOT NULL," +
                "amount REAL NOT NULL," +
                "date TEXT NOT NULL," +
                "note TEXT," +
                "FOREIGN KEY(customer_id) REFERENCES customers(id)," +
                "FOREIGN KEY(transaction_id) REFERENCES account_transactions(id))");

        createExchangeTables(db);
        createRemittanceTable(db);
    }

    private void createExchangeTables(SQLiteDatabase db) {

        db.execSQL("CREATE TABLE IF NOT EXISTS exchange_rates (" +
                "currency_code TEXT PRIMARY KEY," +
                "currency_name TEXT NOT NULL," +
                "buy_rate REAL NOT NULL," +
                "sell_rate REAL NOT NULL," +
                "updated_at TEXT DEFAULT CURRENT_TIMESTAMP)");

        db.execSQL("CREATE TABLE IF NOT EXISTS rate_history (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "currency_code TEXT NOT NULL," +
                "buy_rate REAL NOT NULL," +
                "sell_rate REAL NOT NULL," +
                "recorded_at TEXT DEFAULT CURRENT_TIMESTAMP)");

        db.execSQL("CREATE TABLE IF NOT EXISTS exchange_transactions (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "direction TEXT NOT NULL," +
                "currency_code TEXT NOT NULL," +
                "foreign_amount REAL NOT NULL," +
                "exchange_rate REAL NOT NULL," +
                "afn_amount REAL NOT NULL," +
                "customer_id INTEGER," +
                "date TEXT NOT NULL," +
                "note TEXT," +
                "FOREIGN KEY(customer_id) REFERENCES customers(id))");
    }

    // جدول حواله‌ها
    private void createRemittanceTable(SQLiteDatabase db) {

        db.execSQL("CREATE TABLE IF NOT EXISTS remittances (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "tracking_number TEXT NOT NULL UNIQUE," +
                "direction TEXT NOT NULL," +
                "sender_name TEXT NOT NULL," +
                "sender_phone TEXT," +
                "receiver_name TEXT NOT NULL," +
                "receiver_phone TEXT," +
                "destination_country TEXT," +
                "destination_city TEXT," +
                "amount REAL NOT NULL," +
                "currency_code TEXT NOT NULL," +
                "exchange_rate REAL DEFAULT 1," +
                "fee REAL DEFAULT 0," +
                "fee_currency_code TEXT NOT NULL DEFAULT 'AFN'," +
                "status TEXT NOT NULL DEFAULT 'PENDING'," +
                "date TEXT NOT NULL," +
                "note TEXT," +
                "created_at TEXT DEFAULT CURRENT_TIMESTAMP)");

        db.execSQL(
                "CREATE INDEX IF NOT EXISTS idx_remittance_date " +
                "ON remittances(date)"
        );
    }

    @Override
    public void onUpgrade(SQLiteDatabase db,
                          int oldVersion, int newVersion) {

        if (oldVersion < 2) {
            createExchangeTables(db);
        }

        if (oldVersion < 3) {
            createRemittanceTable(db);
        } else if (oldVersion < 4) {
            db.execSQL(
                    "ALTER TABLE remittances ADD COLUMN " +
                    "fee_currency_code TEXT NOT NULL DEFAULT 'AFN'"
            );
        }
    }

    // ثبت مشتری
    public long addCustomer(String name, String phone, String address) {

        SQLiteDatabase db = getWritableDatabase();

        ContentValues values = new ContentValues();
        values.put("name", name);
        values.put("phone", phone);
        values.put("address", address);

        return db.insert("customers", null, values);
    }

    // ثبت کالا
    public long addProduct(String name, String barcode,
                           double quantity, double purchasePrice,
                           double salePrice) {

        SQLiteDatabase db = getWritableDatabase();

        ContentValues values = new ContentValues();
        values.put("name", name);
        values.put("barcode", barcode);
        values.put("quantity", quantity);
        values.put("purchase_price", purchasePrice);
        values.put("sale_price", salePrice);

        return db.insert("products", null, values);
    }

    // ثبت معامله
    public long addTransaction(String type, String mode,
                               long customerId, double total,
                               double paid, String date, String note) {

        SQLiteDatabase db = getWritableDatabase();

        ContentValues values = new ContentValues();
        values.put("type", type);
        values.put("mode", mode);

        if (customerId > 0) {
            values.put("customer_id", customerId);
        } else {
            values.putNull("customer_id");
        }

        values.put("total_amount", total);
        values.put("paid_amount", paid);
        values.put("date", date);
        values.put("note", note);

        return db.insert("account_transactions", null, values);
    }

    // ثبت پرداخت
    public long addPayment(long customerId, long transactionId,
                           String type, double amount,
                           String date, String note) {

        SQLiteDatabase db = getWritableDatabase();

        ContentValues values = new ContentValues();

        if (customerId > 0) {
            values.put("customer_id", customerId);
        } else {
            values.putNull("customer_id");
        }

        if (transactionId > 0) {
            values.put("transaction_id", transactionId);
        } else {
            values.putNull("transaction_id");
        }

        values.put("type", type);
        values.put("amount", amount);
        values.put("date", date);
        values.put("note", note);

        return db.insert("payments", null, values);
    }

    // ثبت یا تغییر نرخ ارز
    public boolean saveExchangeRate(String code, String name,
                                     double buyRate, double sellRate) {

        if (code == null || name == null ||
                code.trim().isEmpty() || name.trim().isEmpty() ||
                buyRate <= 0 || sellRate <= 0) {
            return false;
        }

        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();

        try {
            ContentValues values = new ContentValues();
            values.put("currency_code", code);
            values.put("currency_name", name);
            values.put("buy_rate", buyRate);
            values.put("sell_rate", sellRate);

            db.insertWithOnConflict(
                    "exchange_rates",
                    null,
                    values,
                    SQLiteDatabase.CONFLICT_REPLACE
            );

            ContentValues history = new ContentValues();
            history.put("currency_code", code);
            history.put("buy_rate", buyRate);
            history.put("sell_rate", sellRate);

            db.insert("rate_history", null, history);

            db.setTransactionSuccessful();
            return true;

        } finally {
            db.endTransaction();
        }
    }

    // دریافت نرخ‌های ارز
    public Cursor getAllExchangeRates() {

        SQLiteDatabase db = getReadableDatabase();

        return db.rawQuery(
                "SELECT * FROM exchange_rates ORDER BY currency_code",
                null
        );
    }

    // ثبت خرید یا فروش ارز
    public long addExchangeTransaction(
            String direction,
            String currencyCode,
            double foreignAmount,
            double exchangeRate,
            long customerId,
            String date,
            String note) {

        if (foreignAmount <= 0 || exchangeRate <= 0) {
            return -1;
        }

        SQLiteDatabase db = getWritableDatabase();

        ContentValues values = new ContentValues();
        values.put("direction", direction);
        values.put("currency_code", currencyCode);
        values.put("foreign_amount", foreignAmount);
        values.put("exchange_rate", exchangeRate);
        values.put("afn_amount", foreignAmount * exchangeRate);

        if (customerId > 0) {
            values.put("customer_id", customerId);
        } else {
            values.putNull("customer_id");
        }

        values.put("date", date);
        values.put("note", note);

        return db.insert("exchange_transactions", null, values);
    }

    // ثبت حواله با ارز جداگانه برای کارمزد
    public long addRemittance(
            String trackingNumber,
            String direction,
            String senderName,
            String senderPhone,
            String receiverName,
            String receiverPhone,
            String country,
            String city,
            double amount,
            String currencyCode,
            double exchangeRate,
            double fee,
            String feeCurrencyCode,
            String date,
            String note) {

        if (trackingNumber == null ||
                trackingNumber.trim().isEmpty() ||
                senderName == null || senderName.trim().isEmpty() ||
                receiverName == null || receiverName.trim().isEmpty() ||
                amount <= 0 || exchangeRate <= 0 || fee < 0 ||
                currencyCode == null || currencyCode.trim().isEmpty() ||
                (!"OUTGOING".equals(direction) &&
                 !"INCOMING".equals(direction))) {
            return -1;
        }

        if (feeCurrencyCode == null ||
                feeCurrencyCode.trim().isEmpty()) {
            feeCurrencyCode = "AFN";
        }

        SQLiteDatabase db = getWritableDatabase();

        ContentValues values = new ContentValues();

        values.put("tracking_number", trackingNumber.trim());
        values.put("direction", direction);
        values.put("sender_name", senderName);
        values.put("sender_phone", senderPhone);
        values.put("receiver_name", receiverName);
        values.put("receiver_phone", receiverPhone);
        values.put("destination_country", country);
        values.put("destination_city", city);
        values.put("amount", amount);
        values.put("currency_code", currencyCode);
        values.put("exchange_rate", exchangeRate);
        values.put("fee", fee);
        values.put("fee_currency_code", feeCurrencyCode);
        values.put("status", "PENDING");
        values.put("date", date);
        values.put("note", note);

        return db.insert("remittances", null, values);
    }

    // دریافت تمام حواله‌ها
    public Cursor getAllRemittances() {

        SQLiteDatabase db = getReadableDatabase();

        return db.rawQuery(
                "SELECT * FROM remittances ORDER BY id DESC",
                null
        );
    }

    // جست‌وجوی حواله با شماره پیگیری
    public Cursor getRemittanceByTrackingNumber(
            String trackingNumber) {

        SQLiteDatabase db = getReadableDatabase();

        return db.rawQuery(
                "SELECT * FROM remittances WHERE tracking_number = ?",
                new String[]{trackingNumber}
        );
    }

    // تغییر وضعیت حواله
    public boolean updateRemittanceStatus(long id, String status) {

        if (!"PENDING".equals(status) &&
                !"PAID".equals(status) &&
                !"CANCELLED".equals(status)) {
            return false;
        }

        SQLiteDatabase db = getWritableDatabase();

        ContentValues values = new ContentValues();
        values.put("status", status);

        return db.update(
                "remittances",
                values,
                "id = ?",
                new String[]{String.valueOf(id)}
        ) > 0;
    }

    // دریافت فهرست مشتریان
    public Cursor getAllCustomers() {

        SQLiteDatabase db = getReadableDatabase();

        return db.rawQuery(
                "SELECT * FROM customers ORDER BY id DESC",
                null
        );
    }
}
