package com.example.hesabketab;

import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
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
        TextView title=text(( "broker".equals(type)?"حساب صراف: ":"حساب مشتری: ")+name,22);title.setGravity(Gravity.CENTER);root.addView(title);
        LinearLayout actions=new LinearLayout(this);actions.setOrientation(LinearLayout.VERTICAL);root.addView(actions);
        addAction(actions,"ثبت حواله",RemittanceActivity.class);
        addAction(actions,"ثبت دریافت",PaymentsActivity.class);
        addAction(actions,"ثبت پرداخت",PaymentsActivity.class);
        addAction(actions,"خرید و فروش ارز",ExchangeActivity.class);
        root.addView(text("بیلانس حساب",19)); balance=new LinearLayout(this);balance.setOrientation(LinearLayout.VERTICAL);root.addView(balance); refreshBalance();
        root.addView(text("تمام معاملات و سوابق",19)); history=new LinearLayout(this);history.setOrientation(LinearLayout.VERTICAL);root.addView(history);
    }
    private void addAction(LinearLayout parent,String label,Class<?> target){
        Button b=new Button(this);b.setText(label);parent.addView(b);
        b.setOnClickListener(v->{Intent i=new Intent(this,target).putExtra("add_form_only",true);
            if("broker".equals(type)) i.putExtra("preset_broker_id",accountId);
            else i.putExtra("preset_customer_id",accountId);
            if(target==PaymentsActivity.class && "ثبت دریافت".equals(label)) i.putExtra("preset_payment_type","RECEIVE");
            if(target==PaymentsActivity.class && "ثبت پرداخت".equals(label)) i.putExtra("preset_payment_type","PAY");
            startActivity(i);
        });
    }
    private void refreshBalance(){
        for(String c:currencies){double value="broker".equals(type)?db.getBrokerBalance(accountId,c):db.getCustomerBalance(accountId,c);if(Math.abs(value)<0.000001)continue;
            String state="broker".equals(type)?(value>0?"طلب از صراف":"بدهی به صراف"):(value<0?"طلب از مشتری":"بدهی به مشتری");
            root.addView(text(c+": "+String.format(Locale.US,"%,.2f",Math.abs(value))+" — "+state,16));
        }
    }
    private void addHistory(String s){TextView t=text(s,15);t.setBackgroundColor(CARD_DARK);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(0,dp(5),0,dp(5));history.addView(t,p);}
    private void loadHistory(){
        history.removeAllViews();
        String sql;
        if("broker".equals(type)){
            sql="SELECT date,description,currency_code,amount,'حواله/حساب صراف' kind FROM broker_ledger WHERE broker_id=? UNION ALL SELECT date,description,currency_code,amount,'دریافت/پرداخت' FROM broker_payment_ledger WHERE broker_id=? UNION ALL SELECT date,description,currency_code,amount,'معامله ارز' FROM broker_exchange_ledger WHERE broker_id=? ORDER BY date DESC";
            try(Cursor c=db.getReadableDatabase().rawQuery(sql,new String[]{""+accountId,""+accountId,""+accountId})){
                while(c.moveToNext()) addHistory(c.getString(0)+"\n"+c.getString(4)+" — "+c.getString(1)+"\n"+String.format(Locale.US,"%,.2f",c.getDouble(3))+" "+c.getString(2));
            }
        }else{
            try(Cursor c=db.getCustomerLedger(accountId)){
                while(c.moveToNext()) addHistory(c.getString(c.getColumnIndexOrThrow("date"))+"\n"+c.getString(c.getColumnIndexOrThrow("description"))+"\n"+String.format(Locale.US,"%,.2f",c.getDouble(c.getColumnIndexOrThrow("amount")))+" "+c.getString(c.getColumnIndexOrThrow("currency_code")));
            }
xample.hesabketab;

import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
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
        TextView title=text(( "broker".equals(type)?"حساب صراف: ":"حساب مشتری: ")+name,22);title.setGravity(Gravity.CENTER);root.addView(title);
        LinearLayout actions=new LinearLayout(this);actions.setOrientation(LinearLayout.VERTICAL);root.addView(actions);
        addAction(actions,"ثبت حواله",RemittanceActivity.class);
        addAction(actions,"ثبت دریافت",PaymentsActivity.class);
        addAction(actions,"ثبت پرداخت",PaymentsActivity.class);
        addAction(actions,"خرید و فروش ارز",ExchangeActivity.class);
        root.addView(text("بیلانس حساب",19)); balance=new LinearLayout(this);balance.setOrientation(LinearLayout.VERTICAL);root.addView(balance); refreshBalance();
        root.addView(text("تمام معاملات و سوابق",19)); history=new LinearLayout(this);history.setOrientation(LinearLayout.VERTICAL);root.addView(history);
    }
    private void addAction(LinearLayout parent,String label,Class<?> target){
        Button b=new Button(this);b.setText(label);parent.addView(b);
        b.setOnClickListener(v->{Intent i=new Intent(this,target).putExtra("add_form_only",true);
            if("broker".equals(type)) i.putExtra("preset_broker_id",accountId);
            else i.putExtra("preset_customer_id",accountId);
            if(target==PaymentsActivity.class && "ثبت دریافت".equals(label)) i.putExtra("preset_payment_type","RECEIVE");
            if(target==PaymentsActivity.class && "ثبت پرداخت".equals(label)) i.putExtra("preset_payment_type","PAY");
            startActivity(i);
        });
    }
    private void refreshBalance(){
        for(String c:currencies){double value="broker".equals(type)?db.getBrokerBalance(accountId,c):db.getCustomerBalance(accountId,c);if(Math.abs(value)<0.000001)continue;
            String state="broker".equals(type)?(value>0?"طلب از صراف":"بدهی به صراف"):(value<0?"طلب از مشتری":"بدهی به مشتری");
            root.addView(text(c+": "+String.format(Locale.US,"%,.2f",Math.abs(value))+" — "+state,16));
        }
    }
    private void addHistory(String s){TextView t=text(s,15);t.setBackgroundColor(CARD_DARK);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(0,dp(5),0,dp(5));history.addView(t,p);}
    private void loadHistory(){
        history.removeAllViews();
        String sql;
        if("broker".equals(type)){
            sql="SELECT date,description,currency_code,amount,'حواله/حساب صراف' kind FROM broker_ledger WHERE broker_id=? UNION ALL SELECT date,description,currency_code,amount,'دریافت/پرداخت' FROM broker_payment_ledger WHERE broker_id=? UNION ALL SELECT date,description,currency_code,amount,'معامله ارز' FROM broker_exchange_ledger WHERE broker_id=? ORDER BY date DESC";
            try(Cursor c=db.getReadableDatabase().rawQuery(sql,new String[]{""+accountId,""+accountId,""+accountId})){
                while(c.moveToNext()) addHistory(c.getString(0)+"\n"+c.getString(4)+" — "+c.getString(1)+"\n"+String.format(Locale.US,"%,.2f",c.getDouble(3))+" "+c.getString(2));
            }
        }else{
            try(Cursor c=db.getCustomerLedger(accountId)){
                while(c.moveToNext()) addHistory(c.getString(c.getColumnIndexOrThrow("date"))+"\n"+c.getString(c.getColumnIndexOrThrow("description"))+"\n"+String.format(Locale.US,"%,.2f",c.getDouble(c.getColumnIndexOrThrow("amount")))+" "+c.getString(c.getColumnIndexOrThrow("currency_code")));
            }
            try(Cursor c=db.getCustomerRemittances(accountId)){
                while(c.moveToNext()) addHistory(c.getString(c.getColumnIndexOrThrow("date"))+"\nحواله "+c.getString(c.getColumnIndexOrThrow("tracking_number"))+" — "+("INCOMING".equals(c.getString(c.getColumnIndexOrThrow("direction")))?"دریافتی":"ارسالی")+"\n"+String.format(Locale.US,"%,.2f",c.getDouble(c.getColumnIndexOrThrow("amount")))+" "+c.getString(c.getColumnIndexOrThrow("currency_code")));
            }
        }
        if(history.getChildCount()==0) addHistory("هنوز معامله‌ای ثبت نشده است.");
    }
    @Override protected void onResume(){super.onResume();if(db!=null&&history!=null){refreshBalance();loadHistory();}}
    @Override protected void onDestroy(){if(db!=null)db.close();super.onDestroy();}
}