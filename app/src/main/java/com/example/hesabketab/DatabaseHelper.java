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
    private static final int DATABASE_VERSION = 17;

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
                "currency_code TEXT NOT NULL DEFAULT 'AFN'," +
                "broker_id INTEGER DEFAULT 0," +
                "date TEXT NOT NULL," +
                "note TEXT," +
                "FOREIGN KEY(customer_id) REFERENCES customers(id)," +
                "FOREIGN KEY(transaction_id) REFERENCES account_transactions(id))");

        createExchangeTables(db);
        createRemittanceTable(db);
        createCustomerLedgerTable(db);
        createBrokerTables(db);
        createBrokerExchangeLedgerTable(db);
        createBrokerPaymentLedgerTable(db);
        createAuditLog(db);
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
                "source_city TEXT," +
                "amount REAL NOT NULL," +
                "currency_code TEXT NOT NULL," +
                "payment_currency_code TEXT NOT NULL DEFAULT 'AFN'," +
                "payment_amount REAL DEFAULT 0," +
                "exchange_rate REAL DEFAULT 1," +
                "fee REAL DEFAULT 0," +
                "fee_currency_code TEXT NOT NULL DEFAULT 'AFN'," +
                "sender_customer_id INTEGER DEFAULT 0," +
                "receiver_customer_id INTEGER DEFAULT 0," +
                "broker_id INTEGER DEFAULT 0," +
                "payer_party_type TEXT NOT NULL DEFAULT 'CENTER'," +
                "status TEXT NOT NULL DEFAULT 'PENDING'," +
                "date TEXT NOT NULL," +
                "note TEXT," +
                "image_path TEXT," +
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

    private void createBrokerTables(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE IF NOT EXISTS brokers (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "name TEXT NOT NULL COLLATE NOCASE UNIQUE," +
                "phone TEXT," +
                "address TEXT," +
                "created_at TEXT DEFAULT CURRENT_TIMESTAMP)");

        db.execSQL("CREATE TABLE IF NOT EXISTS broker_ledger (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "broker_id INTEGER NOT NULL," +
                "remittance_id INTEGER NOT NULL," +
                "currency_code TEXT NOT NULL," +
                "amount REAL NOT NULL," +
                "description TEXT," +
                "date TEXT NOT NULL," +
                "FOREIGN KEY(broker_id) REFERENCES brokers(id)," +
                "FOREIGN KEY(remittance_id) REFERENCES remittances(id))");

        db.execSQL("CREATE INDEX IF NOT EXISTS idx_broker_ledger " +
                "ON broker_ledger(broker_id, currency_code)");
    }

    private void createBrokerExchangeLedgerTable(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE IF NOT EXISTS broker_exchange_ledger (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "broker_id INTEGER NOT NULL," +
                "exchange_transaction_id INTEGER NOT NULL," +
                "currency_code TEXT NOT NULL," +
                "amount REAL NOT NULL," +
                "description TEXT," +
                "date TEXT NOT NULL," +
                "FOREIGN KEY(broker_id) REFERENCES brokers(id)," +
                "FOREIGN KEY(exchange_transaction_id) REFERENCES exchange_transactions(id))");
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_broker_exchange_ledger " +
                "ON broker_exchange_ledger(broker_id, currency_code)");
    }


    private void createBrokerPaymentLedgerTable(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE IF NOT EXISTS broker_payment_ledger (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "broker_id INTEGER NOT NULL," +
                "payment_id INTEGER NOT NULL," +
                "currency_code TEXT NOT NULL," +
                "amount REAL NOT NULL," +
                "description TEXT," +
                "date TEXT NOT NULL," +
                "FOREIGN KEY(broker_id) REFERENCES brokers(id)," +
                "FOREIGN KEY(payment_id) REFERENCES payments(id))");
    }

    private void createAuditLog(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE IF NOT EXISTS audit_logs (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT," +
                "table_name TEXT NOT NULL," +
                "operation TEXT NOT NULL," +
                "record_id TEXT," +
                "details TEXT," +
                "created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC)");
        createAuditTriggers(db, "customers",
                "COALESCE(NEW.name,'') || ' | ' || COALESCE(NEW.phone,'')",
                "COALESCE(OLD.name,'') || ' | ' || COALESCE(OLD.phone,'')");
        createAuditTriggers(db, "brokers",
                "COALESCE(NEW.name,'') || ' | ' || COALESCE(NEW.phone,'')",
                "COALESCE(OLD.name,'') || ' | ' || COALESCE(OLD.phone,'')");
        createAuditTriggers(db, "payments",
                "COALESCE(NEW.type,'') || ' | ' || CAST(NEW.amount AS TEXT) || ' ' || COALESCE(NEW.currency_code,'') || ' | ' || COALESCE(NEW.date,'')",
                "COALESCE(OLD.type,'') || ' | ' || CAST(OLD.amount AS TEXT) || ' ' || COALESCE(OLD.currency_code,'') || ' | ' || COALESCE(OLD.date,'')");
        createAuditTriggers(db, "remittances",
                "COALESCE(NEW.tracking_number,'') || ' | ' || COALESCE(NEW.direction,'') || ' | ' || CAST(NEW.amount AS TEXT) || ' ' || COALESCE(NEW.currency_code,'') || ' | ' || COALESCE(NEW.status,'')",
                "COALESCE(OLD.tracking_number,'') || ' | ' || COALESCE(OLD.direction,'') || ' | ' || CAST(OLD.amount AS TEXT) || ' ' || COALESCE(OLD.currency_code,'') || ' | ' || COALESCE(OLD.status,'')");
        createAuditTriggers(db, "exchange_transactions",
                "COALESCE(NEW.direction,'') || ' | ' || CAST(NEW.foreign_amount AS TEXT) || ' ' || COALESCE(NEW.currency_code,'') || ' | نرخ ' || CAST(NEW.exchange_rate AS TEXT) || ' | ' || COALESCE(NEW.date,'')",
                "COALESCE(OLD.direction,'') || ' | ' || CAST(OLD.foreign_amount AS TEXT) || ' ' || COALESCE(OLD.currency_code,'') || ' | نرخ ' || CAST(OLD.exchange_rate AS TEXT) || ' | ' || COALESCE(OLD.date,'')");
    }

    private void createAuditTriggers(SQLiteDatabase db, String table,
                                     String newDetails, String oldDetails) {
        db.execSQL("CREATE TRIGGER IF NOT EXISTS audit_" + table + "_insert AFTER INSERT ON " + table +
                " BEGIN INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('" +
                table + "','ثبت',CAST(NEW.id AS TEXT)," + newDetails + "); END");
        db.execSQL("CREATE TRIGGER IF NOT EXISTS audit_" + table + "_update AFTER UPDATE ON " + table +
                " BEGIN INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('" +
                table + "','ویرایش',CAST(NEW.id AS TEXT),'قبل: ' || " + oldDetails +
                " || ' | بعد: ' || " + newDetails + "); END");
        db.execSQL("CREATE TRIGGER IF NOT EXISTS audit_" + table + "_delete AFTER DELETE ON " + table +
                " BEGIN INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('" +
                table + "','حذف',CAST(OLD.id AS TEXT)," + oldDetails + "); END");
    }

    public Cursor getAuditLogs(int limit) {
        return getReadableDatabase().rawQuery(
                "SELECT id,table_name,operation,record_id,details,created_at " +
                "FROM audit_logs ORDER BY id DESC LIMIT ?",
                new String[]{String.valueOf(Math.max(1, Math.min(limit, 1000)))});
    }

    private boolean hasColumn(SQLiteDatabase db, String table, String column) {
        Cursor c = db.rawQuery("PRAGMA table_info(" + table + ")", null);
        try {
            while (c.moveToNext()) {
                if (column.equalsIgnoreCase(c.getString(
                        c.getColumnIndexOrThrow("name")))) {
                    return true;
                }
            }
            return false;
        } finally {
            c.close();
        }
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        if (oldVersion < 2) {
            createExchangeTables(db);
        }

        if (oldVersion < 3) {
            createRemittanceTable(db);
        } else {
            if (oldVersion < 4 &&
                    !hasColumn(db, "remittances", "fee_currency_code")) {
                db.execSQL("ALTER TABLE remittances ADD COLUMN " +
                        "fee_currency_code TEXT NOT NULL DEFAULT 'AFN'");
            }

            if (oldVersion < 5) {
                if (!hasColumn(db, "remittances", "sender_customer_id")) {
                    db.execSQL("ALTER TABLE remittances ADD COLUMN " +
                            "sender_customer_id INTEGER DEFAULT 0");
                }
                if (!hasColumn(db, "remittances", "receiver_customer_id")) {
                    db.execSQL("ALTER TABLE remittances ADD COLUMN " +
                            "receiver_customer_id INTEGER DEFAULT 0");
                }
            }
        }

        if (oldVersion < 6) {
            createCustomerLedgerTable(db);
        }

        if (oldVersion < 7) {
            if (!hasColumn(db, "remittances", "broker_id")) {
                db.execSQL("ALTER TABLE remittances ADD COLUMN " +
                        "broker_id INTEGER DEFAULT 0");
            }
            createBrokerTables(db);
        }

        if (oldVersion < 10) {
            createBrokerExchangeLedgerTable(db);
        }

        if (oldVersion < 11 && !hasColumn(db, "remittances", "image_path")) {
            db.execSQL("ALTER TABLE remittances ADD COLUMN image_path TEXT");
        }

        if (oldVersion < 13) {
            if (!hasColumn(db, "payments", "broker_id")) {
                db.execSQL("ALTER TABLE payments ADD COLUMN broker_id INTEGER DEFAULT 0");
            }
            createBrokerPaymentLedgerTable(db);
        }

        if (oldVersion < 14) {
            if (!hasColumn(db, "brokers", "phone")) db.execSQL("ALTER TABLE brokers ADD COLUMN phone TEXT");
            if (!hasColumn(db, "brokers", "address")) db.execSQL("ALTER TABLE brokers ADD COLUMN address TEXT");
        }

        if (oldVersion < 12 && !hasColumn(db, "payments", "currency_code")) {
            db.execSQL("ALTER TABLE payments ADD COLUMN currency_code TEXT NOT NULL DEFAULT 'AFN'");
        }

        if (oldVersion < 9) {
            if (!hasColumn(db, "remittances", "source_city")) {
                db.execSQL("ALTER TABLE remittances ADD COLUMN source_city TEXT");
            }
        }

        if (oldVersion < 8) {
            if (!hasColumn(db, "remittances", "payment_currency_code")) {
                db.execSQL("ALTER TABLE remittances ADD COLUMN " +
                        "payment_currency_code TEXT NOT NULL DEFAULT 'AFN'");
            }

            if (!hasColumn(db, "remittances", "payment_amount")) {
                db.execSQL("ALTER TABLE remittances ADD COLUMN " +
                        "payment_amount REAL DEFAULT 0");
            }

            db.execSQL("UPDATE remittances SET " +
                    "payment_currency_code = currency_code, " +
                    "payment_amount = amount");
        }

        if (oldVersion < 15) {
            createAuditLog(db);
        }

        if (oldVersion < 16) {
            // Rebuild remittance-linked broker entries to correct old signs and
            // remove duplicate rows created by repeated PAID status updates.
            db.delete("broker_ledger", "remittance_id IN (SELECT id FROM remittances)", null);
            db.execSQL(
                    "INSERT INTO broker_ledger " +
                            "(broker_id,remittance_id,currency_code,amount,description,date) " +
                            "SELECT broker_id,id,currency_code," +
                            "CASE WHEN direction='OUTGOING' THEN amount ELSE -amount END," +
                            "CASE WHEN direction='OUTGOING' THEN 'حواله ارسالی به صراف' " +
                            "ELSE 'پرداخت حواله دریافتی به گیرنده' END,date " +
                            "FROM remittances WHERE status='PAID' AND broker_id>0");
        }

        if (oldVersion < 17) {
            if (!hasColumn(db, "remittances", "payer_party_type")) {
                db.execSQL("ALTER TABLE remittances ADD COLUMN payer_party_type TEXT NOT NULL DEFAULT 'CENTER'");
            }
            // A selected broker on an outgoing remittance is also its payer.
            db.execSQL("UPDATE remittances SET payer_party_type='BROKER' " +
                    "WHERE direction='OUTGOING' AND broker_id>0");
        }
    }

    public long addCustomer(String name, String phone, String address) {
        ContentValues v = new ContentValues();
        v.put("name", name);
        v.put("phone", phone);
        v.put("address", address);
        return getWritableDatabase().insert("customers", null, v);
    }

    public long addProduct(String name, String barcode, double quantity,
                           double purchasePrice, double salePrice) {
        ContentValues v = new ContentValues();
        v.put("name", name);
        v.put("barcode", barcode);
        v.put("quantity", quantity);
        v.put("purchase_price", purchasePrice);
        v.put("sale_price", salePrice);
        return getWritableDatabase().insert("products", null, v);
    }

    public long addTransaction(String type, String mode, long customerId,
                               double total, double paid, String date, String note) {
        ContentValues v = new ContentValues();
        v.put("type", type);
        v.put("mode", mode);
        if (customerId > 0) v.put("customer_id", customerId);
        else v.putNull("customer_id");
        v.put("total_amount", total);
        v.put("paid_amount", paid);
        v.put("date", date);
        v.put("note", note);
        return getWritableDatabase().insert("account_transactions", null, v);
    }

    public long addPayment(long customerId, long transactionId, String type,
                           double amount, String date, String note) {
        return addPayment(customerId, transactionId, type, amount, "AFN", date, note);
    }

    public long addPayment(long customerId, long transactionId, String type,
                           double amount, String currencyCode, String date, String note) {
        return addPayment(customerId, 0, transactionId, type, amount, currencyCode, date, note);
    }

    public long addPayment(long customerId, long brokerId, long transactionId, String type,
                           double amount, String currencyCode, String date, String note) {
        if (amount <= 0 || currencyCode == null || currencyCode.trim().isEmpty()) return -1;
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            ContentValues v = new ContentValues();
            if (customerId > 0) v.put("customer_id", customerId);
            else v.putNull("customer_id");
            if (transactionId > 0) v.put("transaction_id", transactionId);
            else v.putNull("transaction_id");
            v.put("broker_id", Math.max(0, brokerId));
            v.put("type", type);
            v.put("amount", amount);
            v.put("currency_code", currencyCode);
            v.put("date", date);
            v.put("note", note);
            long paymentId = db.insert("payments", null, v);
            if (paymentId <= 0) return -1;
            if (brokerId > 0) {
                ContentValues ledger = new ContentValues();
                ledger.put("broker_id", brokerId);
                ledger.put("payment_id", paymentId);
                ledger.put("currency_code", currencyCode);
                ledger.put("amount", "RECEIVE".equals(type) ? -amount : amount);
                ledger.put("description", "RECEIVE".equals(type) ? "دریافت پول از صراف" : "پرداخت پول به صراف");
                ledger.put("date", date);
                db.insertOrThrow("broker_payment_ledger", null, ledger);
            }
            db.setTransactionSuccessful();
            return paymentId;
        } finally {
            db.endTransaction();
        }
    }

    public Cursor getFinancialReport(String datePattern) {
        return getReadableDatabase().rawQuery(
                "SELECT CASE WHEN type='RECEIVE' THEN 'دریافت' ELSE 'پرداخت' END AS category," +
                "currency_code,amount,date FROM payments WHERE date LIKE ? " +
                "UNION ALL " +
                "SELECT CASE WHEN direction='BUY' THEN 'خرید ارز' ELSE 'فروش ارز' END," +
                "currency_code,foreign_amount,date FROM exchange_transactions WHERE date LIKE ? " +
                "UNION ALL " +
                "SELECT CASE WHEN direction='INCOMING' THEN 'حواله دریافتی' ELSE 'حواله ارسالی' END," +
                "currency_code,amount,date FROM remittances WHERE date LIKE ? AND status!='CANCELLED' " +
                "ORDER BY date DESC",
                new String[]{datePattern, datePattern, datePattern});
    }

    public Cursor getProfitLossReport(String datePattern) {
        return getReadableDatabase().rawQuery(
                "SELECT currency_code, SUM(income) AS income, SUM(expense) AS expense, " +
                "SUM(income)-SUM(expense) AS net FROM (" +
                "SELECT currency_code, CASE WHEN type='RECEIVE' THEN amount ELSE 0 END AS income, " +
                "CASE WHEN type='PAY' THEN amount ELSE 0 END AS expense " +
                "FROM payments WHERE date LIKE ? AND COALESCE(broker_id,0)=0 " +
                "AND customer_id IS NULL " +
                "UNION ALL " +
                "SELECT fee_currency_code AS currency_code, fee AS income, 0 AS expense " +
                "FROM remittances WHERE date LIKE ? AND status!='CANCELLED' AND fee>0" +
                ") GROUP BY currency_code ORDER BY currency_code",
                new String[]{datePattern, datePattern});
    }

    public boolean saveExchangeRate(String code, String name,
                                    double buyRate, double sellRate) {
        if (code == null || name == null || code.trim().isEmpty() ||
                name.trim().isEmpty() || buyRate <= 0 || sellRate <= 0) {
            return false;
        }

        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            ContentValues v = new ContentValues();
            v.put("currency_code", code);
            v.put("currency_name", name);
            v.put("buy_rate", buyRate);
            v.put("sell_rate", sellRate);
            db.insertWithOnConflict("exchange_rates", null, v,
                    SQLiteDatabase.CONFLICT_REPLACE);

            ContentValues h = new ContentValues();
            h.put("currency_code", code);
            h.put("buy_rate", buyRate);
            h.put("sell_rate", sellRate);
            db.insert("rate_history", null, h);

            db.setTransactionSuccessful();
            return true;
        } finally {
            db.endTransaction();
        }
    }


    // نقد خالص: دریافت و پرداخت نقدی، خرید و فروش ارز و کارمزد حواله‌ها
    public double getCashBalance(String currencyCode) {
        Cursor c = getReadableDatabase().rawQuery(
                "SELECT " +
                "COALESCE((SELECT SUM(CASE WHEN type='RECEIVE' THEN amount ELSE -amount END) " +
                "FROM payments WHERE currency_code=?),0) + " +
                "COALESCE((SELECT SUM(CASE WHEN ?='AFN' THEN " +
                "CASE WHEN direction='BUY' THEN -afn_amount ELSE afn_amount END " +
                "ELSE CASE WHEN direction='BUY' THEN foreign_amount ELSE -foreign_amount END END) " +
                "FROM exchange_transactions WHERE ?='AFN' OR currency_code=?),0) + " +
                "COALESCE((SELECT SUM(fee) FROM remittances WHERE fee_currency_code=? " +
                "AND status!='CANCELLED'),0)",
                new String[]{currencyCode,currencyCode,currencyCode,currencyCode,currencyCode});
        try { return c.moveToFirst() ? c.getDouble(0) : 0; }
        finally { c.close(); }
    }

    // مثبت: صراف به ما بدهکار است؛ منفی: ما به صراف بدهکار هستیم
    public double getTotalBrokerReceivable(String currencyCode) {
        return sumBrokerBalancesBySide(currencyCode, true);
    }

    public double getTotalBrokerDebt(String currencyCode) {
        return sumBrokerBalancesBySide(currencyCode, false);
    }

    private double sumBrokerBalancesBySide(String currencyCode, boolean receivable) {
        java.util.ArrayList<Long> brokerIds = new java.util.ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id FROM brokers", null)) {
            while (c.moveToNext()) brokerIds.add(c.getLong(0));
        }
        double total = 0;
        for (Long brokerId : brokerIds) {
            double balance = getBrokerBalance(brokerId, currencyCode);
            if (receivable && balance > 0) total += balance;
            else if (!receivable && balance < 0) total += -balance;
        }
        return total;
    }

    public double getTotalBrokerBalance(String currencyCode) {
        Cursor c = getReadableDatabase().rawQuery(
                "SELECT " +
                "COALESCE((SELECT SUM(l.amount) FROM broker_ledger l WHERE l.currency_code=? " +
                "AND COALESCE(l.description,'') NOT LIKE 'حواله پاس‌شده به صراف%' " +
                "AND COALESCE(l.description,'') NOT LIKE 'پرداخت حواله ارسالی به گیرنده%' " +
                "AND EXISTS (SELECT 1 FROM remittances r WHERE r.id=l.remittance_id AND r.status='PAID')),0) + " +
                "COALESCE((SELECT SUM(amount) FROM broker_exchange_ledger WHERE currency_code=?),0) + " +
                "COALESCE((SELECT SUM(CASE WHEN COALESCE(p.type, CASE WHEN l.description LIKE 'پرداخت پول%' THEN 'PAY' ELSE 'RECEIVE' END)='RECEIVE' THEN ABS(l.amount) ELSE -ABS(l.amount) END) " +
                "FROM broker_payment_ledger l LEFT JOIN payments p ON p.id=l.payment_id WHERE l.currency_code=?),0) + " +
                "COALESCE((SELECT SUM(CASE WHEN p.type='RECEIVE' THEN ABS(p.amount) ELSE -ABS(p.amount) END) FROM payments p " +
                "WHERE p.broker_id>0 AND p.currency_code=? AND NOT EXISTS " +
                "(SELECT 1 FROM broker_payment_ledger l WHERE l.payment_id=p.id AND l.broker_id=p.broker_id)),0) + " +
                "COALESCE((SELECT SUM(CASE WHEN r.direction='OUTGOING' THEN CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END " +
                "ELSE -CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END END) FROM remittances r " +
                "WHERE r.broker_id>0 AND r.status='PAID' " +
                "AND (CASE WHEN r.amount>0 THEN r.currency_code ELSE r.payment_currency_code END)=? " +
                "AND NOT EXISTS (SELECT 1 FROM broker_ledger l WHERE l.remittance_id=r.id AND l.broker_id=r.broker_id " +
                "AND COALESCE(l.description,'') NOT LIKE 'حواله پاس‌شده به صراف%' " +
                "AND COALESCE(l.description,'') NOT LIKE 'کارمزد صراف حواله پاس‌شده%')),0) + " +
                "COALESCE((SELECT SUM(payment_amount) FROM remittances WHERE broker_id>0 " +
                "AND direction='OUTGOING' AND payer_party_type='BROKER' AND status IN ('PENDING','PAID') AND payment_currency_code=?),0)",
                new String[]{currencyCode,currencyCode,currencyCode,currencyCode,currencyCode,currencyCode});
        try { return c.moveToFirst() ? c.getDouble(0) : 0; }
        finally { c.close(); }
    }

    public double getTotalCustomerBalance(String currencyCode) {
        Cursor c = getReadableDatabase().rawQuery(
                "SELECT " +
                "COALESCE((SELECT SUM(amount) FROM customer_ledger WHERE currency_code=?),0) + " +
                "COALESCE((SELECT SUM(CASE WHEN direction='BUY' THEN -foreign_amount ELSE foreign_amount END) " +
                "FROM exchange_transactions WHERE currency_code=? AND customer_id IS NOT NULL),0) + " +
                "COALESCE((SELECT SUM(CASE WHEN type='RECEIVE' THEN -amount ELSE amount END) " +
                "FROM payments WHERE currency_code=? AND customer_id IS NOT NULL),0)",
                new String[]{currencyCode,currencyCode,currencyCode});
        try { return c.moveToFirst() ? c.getDouble(0) : 0; }
        finally { c.close(); }
    }

    public Cursor getAllExchangeRates() {
        return getReadableDatabase().rawQuery(
                "SELECT * FROM exchange_rates ORDER BY currency_code", null);
    }

    public long addExchangeTransaction(String direction, String currencyCode,
                                       double foreignAmount, double exchangeRate,
                                       long customerId, String date, String note) {
        if (foreignAmount <= 0 || exchangeRate <= 0) return -1;
        ContentValues v = new ContentValues();
        v.put("direction", direction);
        v.put("currency_code", currencyCode);
        v.put("foreign_amount", foreignAmount);
        v.put("exchange_rate", exchangeRate);
        v.put("afn_amount", foreignAmount * exchangeRate);
        if (customerId > 0) v.put("customer_id", customerId);
        else v.putNull("customer_id");
        v.put("date", date);
        v.put("note", note);
        return getWritableDatabase().insert("exchange_transactions", null, v);
    }

    public long addBrokerExchangeTransaction(String direction, long brokerId,
                                               String currencyCode, double foreignAmount,
                                               double exchangeRate, String date, String note) {
        return addBrokerExchangeTransaction(direction, brokerId, currencyCode,
                foreignAmount, exchangeRate, date, note, 0);
    }

    public long addBrokerExchangeTransaction(String direction, long brokerId,
                                               String currencyCode, double foreignAmount,
                                               double exchangeRate, String date, String note,
                                               long customerId) {
        if (brokerId <= 0 || foreignAmount <= 0 || exchangeRate <= 0) return -1;
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            ContentValues transaction = new ContentValues();
            transaction.put("direction", direction);
            transaction.put("currency_code", currencyCode);
            transaction.put("foreign_amount", foreignAmount);
            transaction.put("exchange_rate", exchangeRate);
            transaction.put("afn_amount", foreignAmount * exchangeRate);
            if (customerId > 0) transaction.put("customer_id", customerId);
            else transaction.putNull("customer_id");
            transaction.put("date", date);
            transaction.put("note", note);
            long transactionId = db.insert("exchange_transactions", null, transaction);
            if (transactionId <= 0) return -1;

            ContentValues ledger = new ContentValues();
            ledger.put("broker_id", brokerId);
            ledger.put("exchange_transaction_id", transactionId);
            ledger.put("currency_code", currencyCode);
            ledger.put("amount", "BUY".equals(direction) ? -foreignAmount : foreignAmount);
            ledger.put("description", "BUY".equals(direction)
                    ? "خرید ارز از صراف" : "فروش ارز به صراف");
            ledger.put("date", date);
            db.insertOrThrow("broker_exchange_ledger", null, ledger);

            db.setTransactionSuccessful();
            return transactionId;
        } finally {
            db.endTransaction();
        }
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
            long senderCustomerId, long receiverCustomerId,
            String paymentCurrencyCode, double paymentAmount) {

        ContentValues v = new ContentValues();
        v.put("tracking_number", trackingNumber);
        v.put("direction", direction);
        v.put("sender_name", senderName);
        v.put("sender_phone", senderPhone);
        v.put("receiver_name", receiverName);
        v.put("receiver_phone", receiverPhone);
        v.put("source_city", country);
        v.put("destination_city", city);
        v.put("amount", amount);
        v.put("currency_code", currencyCode);
        v.put("payment_currency_code", paymentCurrencyCode);
        v.put("payment_amount", paymentAmount);
        v.put("exchange_rate", exchangeRate);
        v.put("fee", fee);
        v.put("fee_currency_code", feeCurrencyCode);
        v.put("date", date);
        v.put("note", note);
        v.put("sender_customer_id", senderCustomerId);
        v.put("receiver_customer_id", receiverCustomerId);
        return v;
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
        return addRemittance(trackingNumber, direction, senderName, senderPhone,
                receiverName, receiverPhone, country, city, amount, currencyCode,
                exchangeRate, fee, feeCurrencyCode, date, note,
                senderCustomerId, receiverCustomerId, 0);
    }

    public long addRemittance(
            String trackingNumber, String direction,
            String senderName, String senderPhone,
            String receiverName, String receiverPhone,
            String country, String city, double amount,
            String currencyCode, double exchangeRate,
            double fee, String feeCurrencyCode,
            String date, String note,
            long senderCustomerId, long receiverCustomerId, long brokerId) {

        return addRemittance(trackingNumber, direction, senderName, senderPhone,
                receiverName, receiverPhone, country, city, amount, currencyCode,
                exchangeRate, fee, feeCurrencyCode, date, note,
                senderCustomerId, receiverCustomerId, brokerId,
                currencyCode, amount);
    }

    public long addRemittance(
            String trackingNumber, String direction,
            String senderName, String senderPhone,
            String receiverName, String receiverPhone,
            String country, String city, double amount,
            String currencyCode, double exchangeRate,
            double fee, String feeCurrencyCode,
            String date, String note,
            long senderCustomerId, long receiverCustomerId, long brokerId,
            String paymentCurrencyCode, double paymentAmount) {

        if (trackingNumber == null || trackingNumber.trim().isEmpty()) {
            trackingNumber = makeTrackingNumber();
        }

        if (senderName == null || senderName.trim().isEmpty() ||
                receiverName == null || receiverName.trim().isEmpty() ||
                amount <= 0 || exchangeRate <= 0 || fee < 0 ||
                paymentAmount < 0 ||
                currencyCode == null || currencyCode.trim().isEmpty() ||
                paymentCurrencyCode == null || paymentCurrencyCode.trim().isEmpty() ||
                date == null || date.trim().isEmpty() ||
                (!"OUTGOING".equals(direction) && !"INCOMING".equals(direction))) {
            return -1;
        }

        if (feeCurrencyCode == null || feeCurrencyCode.trim().isEmpty()) {
            feeCurrencyCode = "AFN";
        }

        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            ContentValues v = remittanceValues(trackingNumber.trim(), direction,
                    senderName, senderPhone, receiverName, receiverPhone,
                    country, city, amount, currencyCode, exchangeRate,
                    fee, feeCurrencyCode, date, note,
                    senderCustomerId, receiverCustomerId,
                    paymentCurrencyCode, paymentAmount);

            v.put("broker_id", Math.max(0, brokerId));
            v.put("payer_party_type", "OUTGOING".equals(direction) && brokerId > 0 ? "BROKER" : "CENTER");
            v.put("status", "PENDING");

            long id = db.insert("remittances", null, v);
            if (id == -1) return -1;

            applyRemittanceToLedger(db, id);
            applyRemittanceToBrokerLedger(db, id);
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
        return addRemittance(trackingNumber, direction, senderName, senderPhone,
                receiverName, receiverPhone, country, city, amount, currencyCode,
                exchangeRate, fee, feeCurrencyCode, date, note, 0, 0, 0);
    }

    private void insertCustomerLedger(SQLiteDatabase db, long customerId,
                                      long remittanceId, String currency,
                                      double amount, String description, String date) {
        ContentValues v = new ContentValues();
        v.put("customer_id", customerId);
        v.put("remittance_id", remittanceId);
        v.put("currency_code", currency);
        v.put("amount", amount);
        v.put("description", description);
        v.put("date", date);
        db.insertOrThrow("customer_ledger", null, v);
    }

    private void applyRemittanceToLedger(SQLiteDatabase db, long remittanceId) {
        Cursor c = db.rawQuery("SELECT * FROM remittances WHERE id=?",
                new String[]{String.valueOf(remittanceId)});
        try {
            if (!c.moveToFirst()) return;
            if ("CANCELLED".equals(c.getString(c.getColumnIndexOrThrow("status")))) {
                return;
            }

            String direction = c.getString(c.getColumnIndexOrThrow("direction"));
            double amount = c.getDouble(c.getColumnIndexOrThrow("amount"));
            String currency = c.getString(c.getColumnIndexOrThrow("currency_code"));
            double fee = c.getDouble(c.getColumnIndexOrThrow("fee"));
            String feeCurrency = c.getString(c.getColumnIndexOrThrow("fee_currency_code"));
            String date = c.getString(c.getColumnIndexOrThrow("date"));
            long senderId = c.getLong(c.getColumnIndexOrThrow("sender_customer_id"));
            long receiverId = c.getLong(c.getColumnIndexOrThrow("receiver_customer_id"));

            if ("OUTGOING".equals(direction) && senderId > 0) {
                insertCustomerLedger(db, senderId, remittanceId, currency,
                        -amount, "مبلغ حواله ارسالی", date);
                if (fee > 0) {
                    insertCustomerLedger(db, senderId, remittanceId, feeCurrency,
                            -fee, "کارمزد حواله ارسالی", date);
                }
            } else if ("INCOMING".equals(direction) && receiverId > 0) {
                insertCustomerLedger(db, receiverId, remittanceId, currency,
                        amount, "مبلغ حواله دریافتی", date);
            }
        } finally {
            c.close();
        }
    }

    private void applyRemittanceToBrokerLedger(SQLiteDatabase db, long remittanceId) {
        // Replace any prior entry so repeated PAID updates never duplicate the balance.
        db.delete("broker_ledger", "remittance_id=?",
                new String[]{String.valueOf(remittanceId)});

        Cursor c = db.rawQuery(
                "SELECT broker_id,direction,status,amount,currency_code,date " +
                        "FROM remittances WHERE id=?",
                new String[]{String.valueOf(remittanceId)});
        try {
            if (!c.moveToFirst()) return;
            long brokerId = c.getLong(0);
            String direction = c.getString(1);
            String status = c.getString(2);
            if (brokerId <= 0 || !"PAID".equals(status)) return;

            double amount = c.getDouble(3);
            String currency = c.getString(4);
            String date = c.getString(5);

            ContentValues v = new ContentValues();
            v.put("broker_id", brokerId);
            v.put("remittance_id", remittanceId);
            v.put("currency_code", currency);
            // Outgoing remittances increase the payer broker's balance;
            // incoming remittances decrease it.
            v.put("amount", "OUTGOING".equals(direction) ? amount : -amount);
            v.put("description", "OUTGOING".equals(direction)
                    ? "حواله ارسالی به صراف" : "پرداخت حواله دریافتی به گیرنده");
            v.put("date", date);
            db.insertOrThrow("broker_ledger", null, v);
        } finally {
            c.close();
        }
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
        long brokerId = getRemittanceBrokerId(id);
        return updateRemittance(id, trackingNumber, direction, senderName,
                senderPhone, receiverName, receiverPhone, country, city,
                amount, currencyCode, exchangeRate, fee, feeCurrencyCode,
                date, note, senderCustomerId, receiverCustomerId, brokerId);
    }

    public boolean updateRemittance(
            long id, String trackingNumber, String direction,
            String senderName, String senderPhone,
            String receiverName, String receiverPhone,
            String country, String city, double amount,
            String currencyCode, double exchangeRate,
            double fee, String feeCurrencyCode,
            String date, String note,
            long senderCustomerId, long receiverCustomerId, long brokerId) {

        return updateRemittance(id, trackingNumber, direction, senderName,
                senderPhone, receiverName, receiverPhone, country, city,
                amount, currencyCode, exchangeRate, fee, feeCurrencyCode,
                date, note, senderCustomerId, receiverCustomerId, brokerId,
                currencyCode, amount);
    }

    public boolean updateRemittance(
            long id, String trackingNumber, String direction,
            String senderName, String senderPhone,
            String receiverName, String receiverPhone,
            String country, String city, double amount,
            String currencyCode, double exchangeRate,
            double fee, String feeCurrencyCode,
            String date, String note,
            long senderCustomerId, long receiverCustomerId, long brokerId,
            String paymentCurrencyCode, double paymentAmount) {

        if (id <= 0 || senderName == null || senderName.trim().isEmpty() ||
                receiverName == null || receiverName.trim().isEmpty() ||
                amount <= 0 || exchangeRate <= 0 || fee < 0 ||
                paymentAmount < 0 ||
                currencyCode == null || currencyCode.trim().isEmpty() ||
                paymentCurrencyCode == null || paymentCurrencyCode.trim().isEmpty() ||
                date == null || date.trim().isEmpty() ||
                (!"OUTGOING".equals(direction) && !"INCOMING".equals(direction))) {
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
            Cursor old = db.rawQuery("SELECT status FROM remittances WHERE id=?",
                    new String[]{String.valueOf(id)});
            if (!old.moveToFirst()) {
                old.close();
                return false;
            }
            String oldStatus = old.getString(0);
            old.close();

            ContentValues v = remittanceValues(trackingNumber.trim(), direction,
                    senderName, senderPhone, receiverName, receiverPhone,
                    country, city, amount, currencyCode, exchangeRate,
                    fee, feeCurrencyCode, date, note,
                    senderCustomerId, receiverCustomerId,
                    paymentCurrencyCode, paymentAmount);

            v.put("broker_id", Math.max(0, brokerId));
            v.put("payer_party_type", "OUTGOING".equals(direction) && brokerId > 0 ? "BROKER" : "CENTER");

            int changed = db.update("remittances", v, "id=?",
                    new String[]{String.valueOf(id)});
            if (changed <= 0) return false;

            db.delete("customer_ledger", "remittance_id=?",
                    new String[]{String.valueOf(id)});
            db.delete("broker_ledger", "remittance_id=?",
                    new String[]{String.valueOf(id)});

            if (!"CANCELLED".equals(oldStatus)) {
                applyRemittanceToLedger(db, id);
                applyRemittanceToBrokerLedger(db, id);
            }

            db.setTransactionSuccessful();
            return true;
        } finally {
            db.endTransaction();
        }
    }

    public boolean setRemittanceImage(long remittanceId, String imagePath) {
        ContentValues values = new ContentValues();
        if (imagePath == null || imagePath.trim().isEmpty()) {
            values.putNull("image_path");
        } else {
            values.put("image_path", imagePath);
        }
        return getWritableDatabase().update("remittances", values,
                "id=?", new String[]{String.valueOf(remittanceId)}) > 0;
    }

    public int getNextOutgoingRemittanceNumber(long brokerId) {
        String prefix = "OUT-" + Math.max(0, brokerId) + "-";
        Cursor c = getReadableDatabase().rawQuery(
                "SELECT COALESCE(MAX(CAST(SUBSTR(tracking_number, ?) AS INTEGER)),0)+1 " +
                "FROM remittances WHERE direction='OUTGOING' AND broker_id=? AND tracking_number LIKE ?",
                new String[]{String.valueOf(prefix.length() + 1),
                        String.valueOf(Math.max(0, brokerId)), prefix + "%"});
        try {
            return c.moveToFirst() ? c.getInt(0) : 1;
        } finally {
            c.close();
        }
    }

    public Cursor getAllRemittances() {
        return getReadableDatabase().rawQuery(
                "SELECT * FROM remittances ORDER BY id DESC", null);
    }

    public Cursor getRemittanceById(long id) {
        return getReadableDatabase().rawQuery(
                "SELECT * FROM remittances WHERE id=?",
                new String[]{String.valueOf(id)});
    }

    public Cursor getRemittanceByTrackingNumber(String trackingNumber) {
        return getReadableDatabase().rawQuery(
                "SELECT * FROM remittances WHERE tracking_number=?",
                new String[]{trackingNumber});
    }

    public Cursor searchRemittances(String query) {
        String value = "%" + query.trim() + "%";
        return getReadableDatabase().rawQuery(
                "SELECT * FROM remittances WHERE tracking_number LIKE ? OR " +
                        "sender_name LIKE ? OR sender_phone LIKE ? OR " +
                        "receiver_name LIKE ? OR receiver_phone LIKE ? OR " +
                        "destination_country LIKE ? OR destination_city LIKE ? OR " +
                        "source_city LIKE ? OR " +
                        "date LIKE ? OR CAST(amount AS TEXT) LIKE ? OR note LIKE ? " +
                        "ORDER BY id DESC",
                new String[]{value, value, value, value, value,
                        value, value, value, value, value, value});
    }

    public boolean updateRemittanceStatus(long id, String status) {
        if (id <= 0 || status == null ||
                (!"PENDING".equals(status) && !"PAID".equals(status) &&
                        !"CANCELLED".equals(status))) {
            return false;
        }

        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            Cursor c = db.rawQuery("SELECT status FROM remittances WHERE id=?",
                    new String[]{String.valueOf(id)});
            if (!c.moveToFirst()) {
                c.close();
                return false;
            }
            String oldStatus = c.getString(0);
            c.close();

            ContentValues v = new ContentValues();
            v.put("status", status);
            int changed = db.update("remittances", v, "id=?",
                    new String[]{String.valueOf(id)});
            if (changed <= 0) return false;

            if ("CANCELLED".equals(status)) {
                db.delete("customer_ledger", "remittance_id=?",
                        new String[]{String.valueOf(id)});
                db.delete("broker_ledger", "remittance_id=?",
                        new String[]{String.valueOf(id)});
            } else {
                if ("CANCELLED".equals(oldStatus)) {
                    applyRemittanceToLedger(db, id);
                }
                // Rebuild this remittance's broker entry for every status change.
                // The helper inserts only when the current status is PAID.
                applyRemittanceToBrokerLedger(db, id);
            }

            db.setTransactionSuccessful();
            return true;
        } finally {
            db.endTransaction();
        }
    }

    public long addBroker(String name) {
        return addBroker(name, "", "");
    }

    public long addBroker(String name, String phone, String address) {
        if (name == null || name.trim().isEmpty()) return -1;
        ContentValues v = new ContentValues();
        v.put("name", name.trim());
        v.put("phone", phone == null ? "" : phone.trim());
        v.put("address", address == null ? "" : address.trim());
        long id = getWritableDatabase().insertWithOnConflict(
                "brokers", null, v, SQLiteDatabase.CONFLICT_IGNORE);
        if (id != -1) return id;

        Cursor c = getReadableDatabase().rawQuery(
                "SELECT id FROM brokers WHERE name=? COLLATE NOCASE",
                new String[]{name.trim()});
        try {
            return c.moveToFirst() ? c.getLong(0) : -1;
        } finally {
            c.close();
        }
    }

    public Cursor getAllBrokers() {
        return getReadableDatabase().rawQuery(
                "SELECT * FROM brokers ORDER BY name COLLATE NOCASE", null);
    }

    public double getBrokerBalance(long brokerId, String currencyCode) {
        Cursor c = getReadableDatabase().rawQuery(
                "SELECT " +
                "COALESCE((SELECT SUM(l.amount) FROM broker_ledger l WHERE l.broker_id=? AND l.currency_code=? " +
                "AND COALESCE(l.description,'') NOT LIKE 'حواله پاس‌شده به صراف%' " +
                "AND COALESCE(l.description,'') NOT LIKE 'پرداخت حواله ارسالی به گیرنده%' " +
                "AND EXISTS (SELECT 1 FROM remittances r WHERE r.id=l.remittance_id AND r.status='PAID')),0) + " +
                "COALESCE((SELECT SUM(amount) FROM broker_exchange_ledger WHERE broker_id=? AND currency_code=?),0) + " +
                "COALESCE((SELECT SUM(CASE WHEN COALESCE(p.type, CASE WHEN l.description LIKE 'پرداخت پول%' THEN 'PAY' ELSE 'RECEIVE' END)='RECEIVE' THEN ABS(l.amount) ELSE -ABS(l.amount) END) " +
                "FROM broker_payment_ledger l LEFT JOIN payments p ON p.id=l.payment_id WHERE l.broker_id=? AND l.currency_code=?),0) + " +
                "COALESCE((SELECT SUM(CASE WHEN p.type='RECEIVE' THEN ABS(p.amount) ELSE -ABS(p.amount) END) FROM payments p " +
                "WHERE p.broker_id=? AND p.currency_code=? AND NOT EXISTS " +
                "(SELECT 1 FROM broker_payment_ledger l WHERE l.payment_id=p.id AND l.broker_id=p.broker_id)),0) + " +
                "COALESCE((SELECT SUM(CASE WHEN r.direction='OUTGOING' THEN CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END " +
                "ELSE -CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END END) FROM remittances r " +
                "WHERE r.broker_id=? AND r.status='PAID' " +
                "AND (CASE WHEN r.amount>0 THEN r.currency_code ELSE r.payment_currency_code END)=? " +
                "AND NOT EXISTS (SELECT 1 FROM broker_ledger l WHERE l.remittance_id=r.id AND l.broker_id=r.broker_id " +
                "AND COALESCE(l.description,'') NOT LIKE 'حواله پاس‌شده به صراف%' " +
                "AND COALESCE(l.description,'') NOT LIKE 'کارمزد صراف حواله پاس‌شده%')),0) + " +
                "COALESCE((SELECT SUM(payment_amount) FROM remittances WHERE broker_id=? " +
                "AND direction='OUTGOING' AND payer_party_type='BROKER' AND status IN ('PENDING','PAID') AND payment_currency_code=?),0)",
                new String[]{String.valueOf(brokerId),currencyCode,String.valueOf(brokerId),currencyCode,
                        String.valueOf(brokerId),currencyCode,String.valueOf(brokerId),currencyCode,
                        String.valueOf(brokerId),currencyCode,String.valueOf(brokerId),currencyCode});
        try { return c.moveToFirst() ? c.getDouble(0) : 0; }
        finally { c.close(); }
    }

    public Cursor getBrokerLedger(long brokerId) {
        return getReadableDatabase().rawQuery(
                "SELECT l.id,l.broker_id,l.remittance_id,l.currency_code,l.amount,l.description,l.date," +
                        "r.tracking_number,r.direction,r.sender_name,r.receiver_name,r.status " +
                        "FROM broker_ledger l LEFT JOIN remittances r ON r.id=l.remittance_id " +
                        "WHERE l.broker_id=? UNION ALL " +
                        "SELECT p.id,p.broker_id,0,p.currency_code,p.amount,p.description,p.date," +
                        "'' AS tracking_number,'PAYMENT' AS direction,'' AS sender_name,'' AS receiver_name," +
                        "'PAYMENT' AS status FROM broker_payment_ledger p WHERE p.broker_id=? " +
                        "ORDER BY date DESC,id DESC",
                new String[]{String.valueOf(brokerId), String.valueOf(brokerId)});
    }

    public long getRemittanceBrokerId(long remittanceId) {
        Cursor c = getReadableDatabase().rawQuery(
                "SELECT broker_id FROM remittances WHERE id=?",
                new String[]{String.valueOf(remittanceId)});
        try {
            return c.moveToFirst() ? c.getLong(0) : 0;
        } finally {
            c.close();
        }
    }

    public boolean setRemittanceBroker(long remittanceId, long brokerId) {
        if (remittanceId <= 0 || brokerId < 0) return false;
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            Cursor current = db.rawQuery("SELECT direction FROM remittances WHERE id=?",
                    new String[]{String.valueOf(remittanceId)});
            String direction;
            try {
                if (!current.moveToFirst()) return false;
                direction = current.getString(0);
            } finally {
                current.close();
            }
            ContentValues v = new ContentValues();
            v.put("broker_id", brokerId);
            v.put("payer_party_type", "OUTGOING".equals(direction) && brokerId > 0 ? "BROKER" : "CENTER");
            int count = db.update("remittances", v, "id=?",
                    new String[]{String.valueOf(remittanceId)});
            if (count <= 0) return false;

            db.delete("broker_ledger", "remittance_id=?",
                    new String[]{String.valueOf(remittanceId)});
            applyRemittanceToBrokerLedger(db, remittanceId);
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
        Cursor c = getReadableDatabase().rawQuery(
                "SELECT COALESCE((SELECT SUM(amount) FROM customer_ledger " +
                        "WHERE customer_id=? AND currency_code=?),0) + " +
                        "COALESCE((SELECT SUM(CASE WHEN direction='BUY' THEN -foreign_amount " +
                        "ELSE foreign_amount END) FROM exchange_transactions " +
                        "WHERE customer_id=? AND currency_code=?),0) + " +
                "COALESCE((SELECT SUM(CASE WHEN type='RECEIVE' THEN -amount ELSE amount END) " +
                        "FROM payments WHERE customer_id=? AND currency_code=?),0)",
                new String[]{String.valueOf(customerId), currencyCode,
                        String.valueOf(customerId), currencyCode,
                        String.valueOf(customerId), currencyCode});
        try {
            return c.moveToFirst() ? c.getDouble(0) : 0;
        } finally {
            c.close();
        }
    }


    public Cursor getCustomerRemittances(long customerId) {
        return getReadableDatabase().rawQuery(
                "SELECT id,tracking_number,direction,sender_name,receiver_name," +
                "amount,currency_code,date,status FROM remittances " +
                "WHERE sender_customer_id=? OR receiver_customer_id=? " +
                "ORDER BY date DESC,id DESC",
                new String[]{String.valueOf(customerId), String.valueOf(customerId)});
    }

    public Cursor getCustomerLedger(long customerId) {
        return getReadableDatabase().rawQuery(
                "SELECT id,customer_id,remittance_id,currency_code,amount,description,date " +
                "FROM customer_ledger WHERE customer_id=? " +
                "UNION ALL " +
                "SELECT id,customer_id,0 AS remittance_id,currency_code," +
                "CASE WHEN direction='BUY' THEN -foreign_amount ELSE foreign_amount END AS amount," +
                "CASE WHEN direction='BUY' THEN 'خرید ارز در معامله' ELSE 'فروش ارز در معامله' END AS description," +
                "date FROM exchange_transactions WHERE customer_id=? " +
                "UNION ALL " +
                "SELECT id,customer_id,0 AS remittance_id,currency_code," +
                "CASE WHEN type='RECEIVE' THEN -amount ELSE amount END AS amount," +
                "CASE WHEN type='RECEIVE' THEN 'دریافت پول از مشتری' ELSE 'پرداخت پول به مشتری' END AS description," +
                "date FROM payments WHERE customer_id=? " +
                "ORDER BY date DESC,id DESC",
                new String[]{String.valueOf(customerId), String.valueOf(customerId),
                        String.valueOf(customerId)});
    }
}
