
package com.example.hesabketab;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import java.util.Locale;
import java.util.UUID;

public class DatabaseHelper extends SQLiteOpenHelper {

    private static final String DATABASE_NAME = "HesabKetab.db";
    private static final int DATABASE_VERSION = 6;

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
        createCustomerLedgerTable(db);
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
                "sender_customer_id INTEGER DEFAULT 0," +
                "receiver_customer_id INTEGER DEFAULT 0," +
                "status TEXT NOT NULL DEFAULT 'PENDING'," +
                "date TEXT NOT NULL," +
                "note TEXT," +
                "created_at TEXT DEFAULT CURRENT_TIMESTAMP)");

        db.execSQL("CREATE INDEX IF NOT EXISTS idx_remittance_date " +
                "ON remittances(date)");
    }

    private void createCustomerLedgerTable(SQLiteDatabase db) {

        db.execSQL("CREATE TABLE IF NOT EXISTS customer_ledger (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "customer_id INTEGER NOT NULL," +
                "remittance_id INTEGER NOT NULL," +
                "currency_code TEXT NOT NULL," +
                "amount REAL NOT NULL," +
                "description TEXT," +
                "date TEXT NOT NULL," +
                "FOREIGN KEY(customer_id) REFERENCES customers(id)," +
                "FOREIGN KEY(remittance_id) REFERENCES remittances(id))");

        db.execSQL("CREATE INDEX IF NOT EXISTS idx_ledger_customer " +
                "ON customer_ledger(customer_id, currency_code)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db,
                          int oldVersion, int newVersion) {

        if (oldVersion < 2) {
            createExchangeTables(db);
        }

        if (oldVersion < 3) {
            createRemittanceTable(db);
        } else {
            if (oldVersion < 4) {
                db.execSQL(
                        "ALTER TABLE remittances ADD COLUMN " +
                        "fee_currency_code TEXT NOT NULL DEFAULT 'AFN'");
            }

            if (oldVersion < 5) {
                db.execSQL(
                        "ALTER TABLE remittances ADD COLUMN " +
                        "sender_customer_id INTEGER DEFAULT 0");

                db.execSQL(
                        "ALTER TABLE remittances ADD COLUMN " +
                        "receiver_customer_id INTEGER DEFAULT 0");
            }
        }

        if (oldVersion < 6) {
            createCustomerLedgerTable(db);
        }
    }

    public long addCustomer(String name, String phone, String address) {

        ContentValues values = new ContentValues();
        values.put("name", name);
        values.put("phone", phone);
        values.put("address", address);

        return getWritableDatabase().insert("customers", null, values);
    }

    public long addProduct(String name, String barcode,
                           double quantity, double purchasePrice,
                           double salePrice) {

        ContentValues values = new ContentValues();
        values.put("name", name);
        values.put("barcode", barcode);
        values.put("quantity", quantity);
        values.put("purchase_price", purchasePrice);
        values.put("sale_price", salePrice);

        return getWritableDatabase().insert("products", null, values);
    }

    public long addTransaction(String type, String mode,
                               long customerId, double total,
                               double paid, String date, String note) {

        ContentValues values = new ContentValues();
        values.put("type", type);
        values.put("mode", mode);

        if (customerId > 0) values.put("customer_id", customerId);
        else values.putNull("customer_id");

        values.put("total_amount", total);
        values.put("paid_amount", paid);
        values.put("date", date);
        values.put("note", note);

        return getWritableDatabase().insert(
                "account_transactions", null, values);
    }

    public long addPayment(long customerId, long transactionId,
                           String type, double amount,
                           String date, String note) {

        ContentValues values = new ContentValues();

        if (customerId > 0) values.put("customer_id", customerId);
        else values.putNull("customer_id");

        if (transactionId > 0) values.put("transaction_id", transactionId);
        else values.putNull("transaction_id");

        values.put("type", type);
        values.put("amount", amount);
        values.put("date", date);
        values.put("note", note);

        return getWritableDatabase().insert("payments", null, values);
    }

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

            db.insertWithOnConflict("exchange_rates", null,
                    values, SQLiteDatabase.CONFLICT_REPLACE);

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

    public Cursor getAllExchangeRates() {
        return getReadableDatabase().rawQuery(
                "SELECT * FROM exchange_rates ORDER BY currency_code",
                null);
    }

    public long addExchangeTransaction(
            String direction, String currencyCode,
            double foreignAmount, double exchangeRate,
            long customerId, String date, String note) {

        if (foreignAmount <= 0 || exchangeRate <= 0) return -1;

        ContentValues values = new ContentValues();
        values.put("direction", direction);
        values.put("currency_code", currencyCode);
        values.put("foreign_amount", foreignAmount);
        values.put("exchange_rate", exchangeRate);
        values.put("afn_amount", foreignAmount * exchangeRate);

        if (customerId > 0) values.put("customer_id", customerId);
        else values.putNull("customer_id");

        values.put("date", date);
        values.put("note", note);

        return getWritableDatabase().insert(
                "exchange_transactions", null, values);
    }

    private String makeTrackingNumber() {
        return "HK-" + UUID.randomUUID().toString()
                .substring(0, 8).toUpperCase(Locale.ROOT);
    }

    private ContentValues remittanceValues(
            String trackingNumber, String direction,
            String senderName, String senderPhone,
            String receiverName, String receiverPhone,
            String country, String city, double amount,
            String currencyCode, double exchangeRate,
            double fee, String feeCurrencyCode,
            String date, String note,
            long senderCustomerId, long receiverCustomerId) {

        ContentValues values = new ContentValues();

        values.put("tracking_number", trackingNumber);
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
        values.put("date", date);
        values.put("note", note);
        values.put("sender_customer_id", senderCustomerId);
        values.put("receiver_customer_id", receiverCustomerId);

        return values;
    }

    public long addRemittance(
            String trackingNumber, String direction,
            String senderName, String senderPhone,
            String receiverName, String receiverPhone,
            String country, String city, double amount,
            String currencyCode, double exchangeRate,
            double fee, String feeCurrencyCode,
            String date, String note,
            long senderCustomerId, long receiverCustomerId) {

        if (trackingNumber == null || trackingNumber.trim().isEmpty()) {
            trackingNumber = makeTrackingNumber();
        }

        if (senderName == null || senderName.trim().isEmpty() ||
                receiverName == null || receiverName.trim().isEmpty() ||
                amount <= 0 || exchangeRate <= 0 || fee < 0 ||
                currencyCode == null || currencyCode.trim().isEmpty() ||
                date == null || date.trim().isEmpty() ||
                (!"OUTGOING".equals(direction) &&
                 !"INCOMING".equals(direction))) {
            return -1;
        }

        if (feeCurrencyCode == null || feeCurrencyCode.trim().isEmpty()) {
            feeCurrencyCode = "AFN";
        }

        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();

        try {
            ContentValues values = remittanceValues(
                    trackingNumber.trim(), direction,
                    senderName, senderPhone,
                    receiverName, receiverPhone,
                    country, city, amount, currencyCode,
                    exchangeRate, fee, feeCurrencyCode,
                    date, note, senderCustomerId, receiverCustomerId);

            values.put("status", "PENDING");

            long id = db.insert("remittances", null, values);

            if (id == -1) return -1;

            applyRemittanceToLedger(db, id);

            db.setTransactionSuccessful();
            return id;

        } finally {
            db.endTransaction();
        }
    }

    public long addRemittance(
            String trackingNumber, String direction,
            String senderName, String senderPhone,
            String receiverName, String receiverPhone,
            String country, String city, double amount,
            String currencyCode, double exchangeRate,
            double fee, String feeCurrencyCode,
            String date, String note) {

        return addRemittance(
                trackingNumber, direction, senderName, senderPhone,
                receiverName, receiverPhone, country, city, amount,
                currencyCode, exchangeRate, fee, feeCurrencyCode,
                date, note, 0, 0);
    }

    private void applyRemittanceToLedger(SQLiteDatabase db, long remittanceId) {

        Cursor cursor = db.rawQuery(
                "SELECT * FROM remittances WHERE id = ?",
                new String[]{String.valueOf(remittanceId)});

        try {
            if (!cursor.moveToFirst()) return;

            String direction = cursor.getString(
                    cursor.getColumnIndexOrThrow("direction"));

            String status = cursor.getString(
                    cursor.getColumnIndexOrThrow("status"));

            if ("CANCELLED".equals(status)) return;

            double amount = cursor.getDouble(
                    cursor.getColumnIndexOrThrow("amount"));

            String currency = cursor.getString(
                    cursor.getColumnIndexOrThrow("currency_code"));

            double fee = cursor.getDouble(
                    cursor.getColumnIndexOrThrow("fee"));

            String feeCurrency = cursor.getString(
                    cursor.getColumnIndexOrThrow("fee_currency_code"));

            String date = cursor.getString(
                    cursor.getColumnIndexOrThrow("date"));

            long senderId = cursor.getLong(
                    cursor.getColumnIndexOrThrow("sender_customer_id"));

            long receiverId = cursor.getLong(
                    cursor.getColumnIndexOrThrow("receiver_customer_id"));

            if ("OUTGOING".equals(direction) && senderId > 0) {

                insertLedgerEntry(db, senderId, remittanceId,
                        currency, -amount, "مبلغ حواله ارسالی", date);

                if (fee > 0) {
                    insertLedgerEntry(db, senderId, remittanceId,
                            feeCurrency, -fee, "کارمزد حواله ارسالی", date);
                }

            } else if ("INCOMING".equals(direction) && receiverId > 0) {

                insertLedgerEntry(db, receiverId, remittanceId,
                        currency, amount, "مبلغ حواله دریافتی", date);
            }

        } finally {
            cursor.close();
        }
    }

    private void insertLedgerEntry(
            SQLiteDatabase db, long customerId, long remittanceId,
            String currency, double amount, String description, String date) {

        ContentValues values = new ContentValues();
        values.put("customer_id", customerId);
        values.put("remittance_id", remittanceId);
        values.put("currency_code", currency);
        values.put("amount", amount);
        values.put("description", description);
        values.put("date", date);

        db.insertOrThrow("customer_ledger", null, values);
    }

    public boolean updateRemittance(
            long id, String trackingNumber, String direction,
            String senderName, String senderPhone,
            String receiverName, String receiverPhone,
            String country, String city, double amount,
            String currencyCode, double exchangeRate,
            double fee, String feeCurrencyCode,
            String date, String note,
            long senderCustomerId, long receiverCustomerId) {

        if (id <= 0 || senderName == null || senderName.trim().isEmpty() ||
                receiverName == null || receiverName.trim().isEmpty() ||
                amount <= 0 || exchangeRate <= 0 || fee < 0 ||
                currencyCode == null || currencyCode.trim().isEmpty() ||
                date == null || date.trim().isEmpty() ||
                (!"OUTGOING".equals(direction) &&
                 !"INCOMING".equals(direction))) {
            return false;
        }

        if (trackingNumber == null || trackingNumber.trim().isEmpty()) {
            trackingNumber = makeTrackingNumber();
        }

        if (feeCurrencyCode == null || feeCurrencyCode.trim().isEmpty()) {
            feeCurrencyCode = "AFN";
        }

        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();

        try {
            Cursor old = db.rawQuery(
                    "SELECT status FROM remittances WHERE id = ?",
                    new String[]{String.valueOf(id)});

            if (!old.moveToFirst()) {
                old.close();
                return false;
            }

            String oldStatus = old.getString(0);
            old.close();

            ContentValues values = remittanceValues(
                    trackingNumber.trim(), direction,
                    senderName, senderPhone,
                    receiverName, receiverPhone,
                    country, city, amount, currencyCode,
                    exchangeRate, fee, feeCurrencyCode,
                    date, note, senderCustomerId, receiverCustomerId);

            int changed = db.update("remittances", values,
                    "id = ?", new String[]{String.valueOf(id)});

            if (changed <= 0) return false;

            db.delete("customer_ledger", "remittance_id = ?",
                    new String[]{String.valueOf(id)});

            if (!"CANCELLED".equals(oldStatus)) {
                applyRemittanceToLedger(db, id);
            }

            db.setTransactionSuccessful();
            return true;

        } finally {
            db.endTransaction();
        }
    }

    public Cursor getAllRemittances() {
        return getReadableDatabase().rawQuery(
                "SELECT * FROM remittances ORDER BY id DESC", null);
    }

    public Cursor getRemittanceById(long id) {
        return getReadableDatabase().rawQuery(
                "SELECT * FROM remittances WHERE id = ?",
                new String[]{String.valueOf(id)});
    }

    public Cursor getRemittanceByTrackingNumber(String trackingNumber) {
        return getReadableDatabase().rawQuery(
                "SELECT * FROM remittances WHERE tracking_number = ?",
                new String[]{trackingNumber});
    }

    public Cursor searchRemittances(String query) {

        String value = "%" + query.trim() + "%";

        return getReadableDatabase().rawQuery(
                "SELECT * FROM remittances WHERE " +
                "tracking_number LIKE ? OR " +
                "sender_name LIKE ? OR " +
                "sender_phone LIKE ? OR " +
                "receiver_name LIKE ? OR " +
                "receiver_phone LIKE ? OR " +
                "destination_country LIKE ? OR " +
                "destination_city LIKE ? OR " +
                "date LIKE ? OR " +
                "CAST(amount AS TEXT) LIKE ? OR " +
                "note LIKE ? " +
                "ORDER BY id DESC",
                new String[]{
                        value, value, value, value, value,
                        value, value, value, value, value
                });
    }

    public boolean updateRemittanceStatus(long id, String status) {

        if (id <= 0 || status == null ||
                (!"PENDING".equals(status) &&
                 !"PAID".equals(status) &&
                 !"CANCELLED".equals(status))) {
            return false;
        }

        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();

        try {
            Cursor cursor = db.rawQuery(
                    "SELECT status FROM remittances WHERE id = ?",
                    new String[]{String.valueOf(id)});

            if (!cursor.moveToFirst()) {
                cursor.close();
                return false;
            }

            String oldStatus = cursor.getString(0);
            cursor.close();

            ContentValues values = new ContentValues();
            values.put("status", status);

            int changed = db.update("remittances", values,
                    "id = ?", new String[]{String.valueOf(id)});

            if (changed <= 0) return false;

            if ("CANCELLED".equals(status)) {

                db.delete("customer_ledger", "remittance_id = ?",
                        new String[]{String.valueOf(id)});

            } else if ("CANCELLED".equals(oldStatus)) {

                applyRemittanceToLedger(db, id);
            }

            db.setTransactionSuccessful();
            return true;

        } finally {
            db.endTransaction();
        }
    }

    public Cursor getAllCustomers() {
        return getReadableDatabase().rawQuery(
                "SELECT * FROM customers ORDER BY id DESC", null);
    }

    public double getCustomerBalance(long customerId, String currencyCode) {

        Cursor cursor = getReadableDatabase().rawQuery(
                "SELECT COALESCE(SUM(amount), 0) FROM customer_ledger " +
                "WHERE customer_id = ? AND currency_code = ?",
                new String[]{
                        String.valueOf(customerId), currencyCode
                });

        try {
            if (cursor.moveToFirst()) return cursor.getDouble(0);
            return 0;
        } finally {
            cursor.close();
        }
    }

    public Cursor getCustomerLedger(long customerId) {

        return getReadableDatabase().rawQuery(
                "SELECT * FROM customer_ledger " +
                "WHERE customer_id = ? ORDER BY id DESC",
                new String[]{String.valueOf(customerId)});
    }
}
