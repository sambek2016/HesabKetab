
package com.example.hesabketab;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

public class DatabaseHelper extends SQLiteOpenHelper {

    private static final String DATABASE_NAME = "HesabKetab.db";
    private static final int DATABASE_VERSION = 1;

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
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
    }

    public long addCustomer(String name, String phone, String address) {
        SQLiteDatabase db = getWritableDatabase();

        ContentValues values = new ContentValues();
        values.put("name", name);
        values.put("phone", phone);
        values.put("address", address);

        return db.insert("customers", null, values);
    }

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

    public Cursor getAllCustomers() {
        SQLiteDatabase db = getReadableDatabase();
        return db.rawQuery(
                "SELECT * FROM customers ORDER BY id DESC", null);
    }
}
