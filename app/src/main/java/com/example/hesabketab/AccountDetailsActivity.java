package com.example.hesabketab;

import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.*;
import java.util.Locale;

public class AccountDetailsActivity extends BaseActivity {
    private DatabaseHelper db;
    private String type, name;
    private long accountId;
    private LinearLayout root, history, balance;
    private final String[] currencies={"AFN","USD","PKR","IRR","SAR","TRY"};
    private int dp(int n){return (int)(n*getResources().getDisplayMetrics().density+0.5f);}
    private TextView text(String s,int size){TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(Color.WHITE);t.setPadding(dp(10),dp(8),dp(10),dp(8));return t;}
    @Override protected void onCreate(Bundle b){
        super.onCreate(b); db=new DatabaseHelper(this);
        type=getIntent().getStringExtra("account_type"); accountId=getIntent().getLongExtra("account_id",0); name=getIntent().getStringExtra("account_name");
        ScrollView scroll=new ScrollView(this); root=new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(dp(16),dp(16),dp(16),dp(24)); root.setBackgroundColor(LIST_DARK); scroll.addView(root); setContentView(scroll);
        TextView title=text(("broker".equals(type)?"حساب صراف: ":"حساب مشتری: ")+name,22);title.setGravity(Gravity.CENTER);root.addView(title);
        Button pdfButton=new Button(this);pdfButton.setText("تبدیل این حساب به PDF");root.addView(pdfButton);pdfButton.setOnClickListener(v->{try{AccountPdfExporter.exportOne(this,db,type,accountId,name);}catch(Exception e){Toast.makeText(this,"ساخت PDF انجام نشد: "+e.getMessage(),Toast.LENGTH_LONG).show();}});
        LinearLayout actions=new LinearLayout(this);actions.setOrientation(LinearLayout.HORIZONTAL);actions.setGravity(Gravity.CENTER);actions.setPadding(0,dp(10),0,dp(12));actions.setWeightSum(3);root.addView(actions);
        addAction(actions,"ثبت حواله",RemittanceActivity.class);
        addPaymentAction(actions);
        addAction(actions,"خرید و فروش ارز",ExchangeActivity.class);
        root.addView(text("بیلانس حساب",19));balance=new LinearLayout(this);balance.setOrientation(LinearLayout.VERTICAL);root.addView(balance);
        root.addView(text("تمام معاملات و سوابق",19));history=new LinearLayout(this);history.setOrientation(LinearLayout.VERTICAL);root.addView(history);
        refreshBalance();loadHistory();
    }
    private GradientDrawable actionBackground(int color) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(28));
        d.setStroke(dp(1), Color.rgb(105,190,255));
        return d;
    }

    private Button makeActionButton(LinearLayout parent, String label, int color) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextColor(Color.WHITE);
        b.setTextSize(12);
        b.setAllCaps(false);
        b.setGravity(Gravity.CENTER);
        b.setPadding(dp(3), dp(4), dp(3), dp(4));
        b.setMinHeight(dp(52));
        b.setBackground(actionBackground(color));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, dp(54), 1f);
        p.setMargins(dp(3), 0, dp(3), 0);
        parent.addView(b, p);
        return b;
    }

    private void addPaymentAction(LinearLayout parent) {
        Button b = makeActionButton(parent, "دریافت / پرداخت", Color.rgb(0,125,190));
        b.setOnClickListener(v -> new android.app.AlertDialog.Builder(this)
                .setTitle("نوع عملیات را انتخاب کنید")
                .setItems(new String[]{"دریافت", "پرداخت"}, (dialog, which) -> {
                    Intent i = new Intent(this, PaymentsActivity.class)
                            .putExtra("add_form_only", true)
                            .putExtra("preset_account_name", name == null ? "" : name);
                    if ("broker".equals(type)) i.putExtra("preset_broker_id", accountId);
                    else i.putExtra("preset_customer_id", accountId);
                    i.putExtra("preset_payment_type", which == 0 ? "RECEIVE" : "PAY");
                    startActivity(i);
                }).show());
    }

    private void addAction(LinearLayout parent,String label,Class<?> target){
        int color = target == RemittanceActivity.class ? Color.rgb(0,105,170) : Color.rgb(25,85,155);
        String shortLabel = target == RemittanceActivity.class ? "ثبت حواله" : "خرید / فروش ارز";
        Button b = makeActionButton(parent, shortLabel, color);
        b.setOnClickListener(v->{Intent i=new Intent(this,target).putExtra("add_form_only",true);
            i.putExtra("preset_account_name", name == null ? "" : name);
            if("broker".equals(type))i.putExtra("preset_broker_id",accountId);else i.putExtra("preset_customer_id",accountId);
            startActivity(i);});
    }
    private void refreshBalance(){
        balance.removeAllViews();boolean any=false;
        for(String c:currencies){double value="broker".equals(type)?db.getBrokerBalance(accountId,c):db.getCustomerBalance(accountId,c);if(Math.abs(value)<0.000001)continue;
            String state="broker".equals(type)?(value>0?"طلب از صراف":"بدهی به صراف"):(value<0?"طلب از مشتری":"بدهی به مشتری");
            balance.addView(text(c+": "+String.format(Locale.US,"%,.2f",Math.abs(value))+" — "+state,16));any=true;}
        if(!any)balance.addView(text("0 (تسویه)",16));
    }
    private void addHistory(String s){TextView t=text(s,15);t.setBackgroundColor(CARD_DARK);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(0,dp(5),0,dp(5));history.addView(t,p);}
    private void loadHistory(){
        history.removeAllViews();
        if("broker".equals(type)){
            String sql="SELECT date,description,currency_code,amount,'حواله' kind FROM broker_ledger WHERE broker_id=? UNION ALL SELECT date,description,currency_code,amount,'معامله ارز' FROM broker_exchange_ledger WHERE broker_id=? ORDER BY date DESC";
            try(Cursor c=db.getReadableDatabase().rawQuery(sql,new String[]{""+accountId,""+accountId})){
                while(c.moveToNext())addHistory(c.getString(0)+"\n"+c.getString(4)+" — "+c.getString(1)+"\n"+String.format(Locale.US,"%,.2f",c.getDouble(3))+" "+c.getString(2));
            }
            try (Cursor p = db.getBrokerCustomerPayments(accountId)) {
                while (p.moveToNext()) {
                    long paymentId = p.getLong(p.getColumnIndexOrThrow("id"));
                    String paymentType = "RECEIVE".equals(p.getString(p.getColumnIndexOrThrow("type")))
                            ? "دریافت از مشتری" : "پرداخت به مشتری";
                    String customerName = p.getString(p.getColumnIndexOrThrow("customer_name"));
                    String currency = p.getString(p.getColumnIndexOrThrow("currency_code"));
                    String date = p.getString(p.getColumnIndexOrThrow("date"));
                    String note = p.getString(p.getColumnIndexOrThrow("note"));
                    double amount = p.getDouble(p.getColumnIndexOrThrow("amount"));
                    boolean deleted = p.getInt(p.getColumnIndexOrThrow("is_deleted")) == 1;

                    LinearLayout card = new LinearLayout(this);
                    card.setOrientation(LinearLayout.VERTICAL);
                    card.setPadding(dp(10), dp(8), dp(10), dp(8));
                    card.setBackgroundColor(CARD_DARK);
                    String detailsText = date + "\n" + paymentType +
                            "\nمشتری: " + (customerName == null ? "—" : customerName) +
                            "\nمبلغ: " + String.format(Locale.US, "%,.2f", amount) + " " + currency +
                            (note == null || note.trim().isEmpty() ? "" : "\nتوضیحات: " + note) +
                            (deleted ? "\nوضعیت: حذف‌شده؛ سابقه محفوظ است" : "");
                    card.addView(text(detailsText, 15));

                    if (!deleted) {
                        Button delete = new Button(this);
                        delete.setText("حذف از حساب با حفظ سابقه");
                        card.addView(delete);
                        delete.setOnClickListener(v -> new android.app.AlertDialog.Builder(this)
                                .setTitle("تأیید حذف")
                                .setMessage("این دریافت/پرداخت از بیلانس خارج می‌شود؛ اما سابقه آن باقی می‌ماند. ادامه می‌دهید؟")
                                .setNegativeButton("انصراف", null)
                                .setPositiveButton("تأیید حذف", (dialog, which) -> {
                                    if (db.softDeleteBrokerPayment(paymentId, accountId)) {
                                        Toast.makeText(this, "معامله حذف شد و سابقه آن محفوظ ماند", Toast.LENGTH_SHORT).show();
                                        refreshBalance();
                                        loadHistory();
                                    } else {
                                        Toast.makeText(this, "حذف انجام نشد", Toast.LENGTH_SHORT).show();
                                    }
                                }).show());
                    }
                    LinearLayout.LayoutParams paymentParams = new LinearLayout.LayoutParams(-1, -2);
                    paymentParams.setMargins(0, dp(5), 0, dp(5));
                    history.addView(card, paymentParams);
                }
            }
        }else{
            try(Cursor c=db.getCustomerLedger(accountId)){
                while(c.moveToNext())addHistory(c.getString(c.getColumnIndexOrThrow("date"))+"\n"+c.getString(c.getColumnIndexOrThrow("description"))+"\n"+String.format(Locale.US,"%,.2f",c.getDouble(c.getColumnIndexOrThrow("amount")))+" "+c.getString(c.getColumnIndexOrThrow("currency_code")));
            }
        }
        if(history.getChildCount()==0)addHistory("هنوز معامله‌ای ثبت نشده است.");
    }
    @Override protected void onResume(){super.onResume();if(db!=null&&history!=null){refreshBalance();loadHistory();}}
    @Override protected void onDestroy(){if(db!=null)db.close();super.onDestroy();}
}