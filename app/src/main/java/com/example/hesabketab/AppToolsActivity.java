package com.example.hesabketab;
import android.app.AlertDialog;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.widget.*;
import androidx.core.content.FileProvider;
import java.io.*;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class AppToolsActivity extends BaseActivity {
 private static final int PICK_BACKUP=701;
 private DatabaseHelper db;
 @Override protected void onCreate(Bundle state){
  super.onCreate(state); db=new DatabaseHelper(this);
  LinearLayout root=new LinearLayout(this);root.setOrientation(1);root.setPadding(20,20,20,20);root.setBackgroundColor(LIST_DARK);
  TextView title=new TextView(this);title.setText("ابزارها و امنیت حساب کتاب");title.setTextColor(-1);title.setTextSize(21);title.setGravity(Gravity.CENTER);root.addView(title);
  add(root,"تهیه نسخه پشتیبان از تمام اطلاعات",v->backup());
  add(root,"بازیابی نسخه پشتیبان",v->restorePicker());
  add(root,"تنظیم یا تغییر رمز ورود",v->setPin());
  add(root,"حذف رمز ورود",v->new AlertDialog.Builder(this).setTitle("حذف رمز").setMessage("رمز ورود حذف شود؟").setNegativeButton("انصراف",null).setPositiveButton("حذف",(d,w)->getSharedPreferences("app_security",0).edit().remove("pin_hash").apply()).show());
  EditText searchBox=new EditText(this);searchBox.setSingleLine(true);searchBox.setHint("جستجو: شماره حواله، نام، مبلغ، یادداشت...");root.addView(searchBox);
  Button searchButton=new Button(this);searchButton.setText("جستجوی همه معاملات");searchButton.setAllCaps(false);root.addView(searchButton);
  TextView searchResults=new TextView(this);searchResults.setTextColor(-1);searchResults.setTextSize(14);searchResults.setPadding(8,12,8,12);root.addView(searchResults);
  searchButton.setOnClickListener(v->searchAcross(searchBox.getText().toString(),searchResults));
  TextView note=new TextView(this);note.setText("نسخه پشتیبان را در جای امن یا گوشی دیگری نگهداری کنید.");note.setTextColor(-1);note.setPadding(8,18,8,8);root.addView(note);setContentView(root);
 }
 private void add(LinearLayout root,String label,android.view.View.OnClickListener l){Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setOnClickListener(l);root.addView(b,new LinearLayout.LayoutParams(-1,-2));}

 private void searchAcross(String raw,TextView output){
  String q=raw==null?"":raw.trim();
  if(q.isEmpty()){output.setText("عبارت جستجو را وارد کنید.");return;}
  String like="%"+q+"%";StringBuilder out=new StringBuilder("نتایج جستجو\\n\\n");int count=0;
  android.database.sqlite.SQLiteDatabase sql=db.getReadableDatabase();
  String[] queries={
   "SELECT tracking_number,date,sender_name,receiver_name,amount,currency_code,'حواله' kind FROM remittances WHERE tracking_number LIKE ? OR sender_name LIKE ? OR receiver_name LIKE ? OR note LIKE ? OR CAST(amount AS TEXT) LIKE ? ORDER BY date DESC LIMIT 100",
   "SELECT name,phone,address,'مشتری' kind FROM customers WHERE name LIKE ? OR phone LIKE ? OR address LIKE ? ORDER BY name LIMIT 100",
   "SELECT name,phone,address,'صراف' kind FROM brokers WHERE name LIKE ? OR phone LIKE ? OR address LIKE ? ORDER BY name LIMIT 100",
   "SELECT type,date,amount,currency_code,note,'دریافت/پرداخت' kind FROM payments WHERE note LIKE ? OR CAST(amount AS TEXT) LIKE ? OR date LIKE ? ORDER BY date DESC LIMIT 100",
   "SELECT direction,date,foreign_amount,currency_code,note,'خرید/فروش ارز' kind FROM exchange_transactions WHERE note LIKE ? OR CAST(foreign_amount AS TEXT) LIKE ? OR date LIKE ? ORDER BY date DESC LIMIT 100"
  };
  String[][] args={{like,like,like,like,like},{like,like,like},{like,like,like},{like,like,like},{like,like,like}};
  for(int i=0;i<queries.length;i++)try(Cursor c=sql.rawQuery(queries[i],args[i])){
   while(c.moveToNext()){count++;out.append("• ").append(c.getString(c.getColumnIndexOrThrow("kind"))).append(" | ");
    for(int col=0;col<c.getColumnCount()-1;col++){if(c.isNull(col))continue;String value=c.getString(col);if(value!=null&&!value.trim().isEmpty())out.append(value).append(" | ");}
    out.append("\\n");
   }
  }catch(Exception ignored){}
  if(count==0)out.append("موردی پیدا نشد.");else out.insert(0,"تعداد نتایج: "+count+"\\n");
  output.setText(out.toString());
 }
\n private void backup(){
  try{db.close();File src=getDatabasePath("HesabKetab.db"),dir=new File(getCacheDir(),"pdf_exports");if(!dir.exists()&&!dir.mkdirs())throw new IOException("پوشه ساخته نشد");
   String stamp=new SimpleDateFormat("yyyyMMdd_HHmm",Locale.US).format(new Date());File copy=new File(dir,"HesabKetab_Backup_"+stamp+".db");
   try(InputStream in=new FileInputStream(src);OutputStream out=new FileOutputStream(copy)){byte[] b=new byte[8192];int n;while((n=in.read(b))>0)out.write(b,0,n);}
   Uri uri=FileProvider.getUriForFile(this,getPackageName()+".fileprovider",copy);Intent send=new Intent(Intent.ACTION_SEND);send.setType("application/octet-stream");send.putExtra(Intent.EXTRA_STREAM,uri);send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);startActivity(Intent.createChooser(send,"ذخیره یا ارسال نسخه پشتیبان"));
  }catch(Exception e){Toast.makeText(this,"پشتیبان‌گیری ناموفق: "+e.getMessage(),1).show();}finally{db=new DatabaseHelper(this);}
 }
 private void restorePicker(){new AlertDialog.Builder(this).setTitle("بازیابی اطلاعات").setMessage("اطلاعات فعلی با نسخه پشتیبان جایگزین می‌شود. ابتدا از اطلاعات فعلی نسخه پشتیبان بگیرید.")
  .setNegativeButton("انصراف",null).setPositiveButton("انتخاب فایل",(d,w)->{Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType("*/*");i.addCategory(Intent.CATEGORY_OPENABLE);startActivityForResult(i,PICK_BACKUP);}).show();}
 @Override protected void onActivityResult(int req,int res,Intent data){super.onActivityResult(req,res,data);if(req!=PICK_BACKUP||res!=RESULT_OK||data==null||data.getData()==null)return;
  File temp=new File(getCacheDir(),"restore.db");
  try{try(InputStream in=getContentResolver().openInputStream(data.getData());OutputStream out=new FileOutputStream(temp)){byte[] b=new byte[8192];int n;while((n=in.read(b))>0)out.write(b,0,n);}
   android.database.sqlite.SQLiteDatabase check=android.database.sqlite.SQLiteDatabase.openDatabase(temp.getPath(),null,android.database.sqlite.SQLiteDatabase.OPEN_READONLY);
   try(Cursor c=check.rawQuery("PRAGMA integrity_check",null)){if(!c.moveToFirst()||!"ok".equalsIgnoreCase(c.getString(0)))throw new IOException("فایل پشتیبان معتبر نیست");}finally{check.close();}
   db.close();File target=getDatabasePath("HesabKetab.db");new File(target.getPath()+"-wal").delete();new File(target.getPath()+"-shm").delete();
   if(!temp.renameTo(target)){try(InputStream in=new FileInputStream(temp);OutputStream out=new FileOutputStream(target)){byte[] b=new byte[8192];int n;while((n=in.read(b))>0)out.write(b,0,n);}temp.delete();}
   db=new DatabaseHelper(this);new AlertDialog.Builder(this).setMessage("بازیابی انجام شد. برنامه را دوباره باز کنید.").setPositiveButton("باشه",(d,w)->finishAffinity()).show();
  }catch(Exception e){db=new DatabaseHelper(this);Toast.makeText(this,"بازیابی ناموفق: "+e.getMessage(),1).show();}
 }
 private void setPin(){EditText input=new EditText(this);input.setInputType(InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_VARIATION_PASSWORD);input.setHint("رمز حداقل ۴ رقمی");
  new AlertDialog.Builder(this).setTitle("تنظیم رمز ورود").setView(input).setNegativeButton("انصراف",null).setPositiveButton("ذخیره",(d,w)->{String p=input.getText().toString();if(p.length()<4){Toast.makeText(this,"رمز باید حداقل ۴ رقم باشد",1).show();return;}getSharedPreferences("app_security",0).edit().putString("pin_hash",hash(p)).apply();Toast.makeText(this,"رمز تنظیم شد",0).show();}).show();}
 public static String hash(String s){try{byte[] a=MessageDigest.getInstance("SHA-256").digest(s.getBytes("UTF-8"));StringBuilder b=new StringBuilder();for(byte x:a)b.append(String.format(Locale.US,"%02x",x));return b.toString();}catch(Exception e){return "";}}
 @Override protected void onDestroy(){if(db!=null)db.close();super.onDestroy();}
}