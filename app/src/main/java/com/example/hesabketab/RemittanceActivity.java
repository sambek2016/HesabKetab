package com.example.hesabketab;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.widget.ImageView;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.InputStream;
import java.io.FileOutputStream;
import android.os.Bundle;
import android.graphics.Color;
import android.text.InputType;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.widget.*;
import android.database.Cursor;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;

public class RemittanceActivity extends BaseActivity {

    private DatabaseHelper db;

    private EditText tracking, sender, receiver;
    private EditText originCity, city, amount, originAmount, fee, date, note, search;

    private Spinner direction, currency, originCurrency, feeCurrency;
    private Spinner senderCustomer, receiverCustomer, brokerSpinner;

    private LinearLayout listLayout;
    private LinearLayout formLayout;
    private Button saveButton;
    private LinearLayout photoSection;
    private ImageView photoPreview;
    private String remittanceImagePath = null;
    private String cameraTempPath = null;
    private long photoForRemittanceId = -1;
    private static final int REQUEST_GALLERY_IMAGE = 4101;
    private static final int REQUEST_CAMERA_IMAGE = 4102;

    private final ArrayList<Long> customerIds = new ArrayList<>();
    private final ArrayList<String> customerNames = new ArrayList<>();

    private final ArrayList<Long> brokerIds = new ArrayList<>();
    private final ArrayList<String> brokerNames = new ArrayList<>();

    private long editingId = -1;
    private boolean addFormOnly = false;

    private final String[] currencies = {
            "USD", "AFN", "PKR", "IRR", "SAR", "TRY"
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        db = new DatabaseHelper(this);
        addFormOnly = getIntent().getBooleanExtra("add_form_only", false);

        ScrollView scroll = new ScrollView(this);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(18, 18, 18, 18);
        root.setBackgroundColor(LIST_DARK);

        scroll.addView(root);
        setContentView(scroll);

        addTitle(root, "ثبت و مدیریت حواله");

        Button plusButton = new Button(this);
        plusButton.setText("+");
        plusButton.setTextSize(24);
        root.addView(plusButton);

        formLayout = new LinearLayout(this);
        formLayout.setOrientation(LinearLayout.VERTICAL);
        root.addView(formLayout);
        formLayout.setVisibility(View.GONE);
        plusButton.setOnClickListener(v ->
                startActivity(new Intent(this, RemittanceActivity.class)
                        .putExtra("add_form_only", true)));

        tracking = addInput(formLayout, "نمبر حواله");

        direction = addSpinner(formLayout,
                new String[]{"حواله ارسالی", "حواله دریافتی"});

        addTitle(formLayout, "مشخصات فرستنده");

        sender = addInput(formLayout, "نام فرستنده");

        addText(formLayout, "حساب مشتری فرستنده:");
        senderCustomer = addSpinner(formLayout,
                new String[]{"بدون اتصال به حساب"});

        addTitle(formLayout, "مشخصات گیرنده");

        receiver = addInput(formLayout, "نام گیرنده");

        addText(formLayout, "حساب مشتری گیرنده:");
        receiverCustomer = addSpinner(formLayout,
                new String[]{"بدون اتصال به حساب"});

        addTitle(formLayout, "مشخصات حواله");

        originCity = addInput(formLayout, "مبدأ حواله (از کجا آمده)");
        city = addInput(formLayout, "مقصد حواله (به کجا می‌رود)");

        addText(formLayout, "مبلغ حواله:");
        amount = addInput(formLayout, "مبلغ حواله", true);

        addText(formLayout, "ارز حواله:");
        currency = addSpinner(formLayout, currencies);

        addText(formLayout, "مبلغ مبدأ:");
        originAmount = addInput(formLayout, "مبلغ مبدأ", true);

        addText(formLayout, "ارز مبدأ:");
        originCurrency = addSpinner(formLayout, currencies);

        fee = addInput(formLayout, "کارمزد", true);
        feeCurrency = addSpinner(formLayout, currencies);
        feeCurrency.setSelection(1);

        date = addInput(formLayout, "تاریخ (مثلاً 2026-12-02)");
        date.setText(today());

        note = addInput(formLayout, "یادداشت");

        photoSection = new LinearLayout(this);
        photoSection.setOrientation(LinearLayout.VERTICAL);
        addTitle(photoSection, "عکس حواله دریافتی (اختیاری)");
        Button cameraButton = new Button(this);
        cameraButton.setText("گرفتن عکس با کمره");
        photoSection.addView(cameraButton);
        cameraButton.setOnClickListener(v -> takeRemittancePhoto());

        Button galleryButton = new Button(this);
        galleryButton.setText("انتخاب عکس از گالری");
        photoSection.addView(galleryButton);
        galleryButton.setOnClickListener(v -> chooseRemittancePhoto());

        photoPreview = new ImageView(this);
        photoPreview.setAdjustViewBounds(true);
        photoPreview.setMaxHeight(420);
        photoPreview.setScaleType(ImageView.ScaleType.FIT_CENTER);
        photoSection.addView(photoPreview);

        Button removePhotoButton = new Button(this);
        removePhotoButton.setText("حذف عکس");
        photoSection.addView(removePhotoButton);
        removePhotoButton.setOnClickListener(v -> {
            remittanceImagePath = null;
            photoPreview.setImageDrawable(null);
            message("عکس انتخاب‌شده حذف شد");
        });
        formLayout.addView(photoSection);
        photoSection.setVisibility(View.GONE);

        direction.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                photoSection.setVisibility(position == 1 ? View.VISIBLE : View.GONE);
                applyProfileCustomerPreset(position);
            }
            @Override public void onNothingSelected(AdapterView<?> parent) { }
        });

        addTitle(formLayout, "ارتباط با صراف");
        addText(formLayout, "انتخاب صراف:");

        brokerSpinner = addSpinner(formLayout,
                new String[]{"بدون صراف"});

        saveButton = new Button(this);
        saveButton.setText("ثبت حواله");
        formLayout.addView(saveButton);
        saveButton.setOnClickListener(v -> saveRemittance());

        Button cancelEdit = new Button(this);
        cancelEdit.setText("لغو ویرایش");
        formLayout.addView(cancelEdit);
        cancelEdit.setOnClickListener(v -> clearForm());

        addTitle(root, "جستجوی حواله");

        search = addInput(root, "نام، مبلغ، تاریخ یا نمبر حواله");

        Button searchButton = new Button(this);
        searchButton.setText("جستجو");
        root.addView(searchButton);
        searchButton.setOnClickListener(v -> searchRemittances());

        Button allButton = new Button(this);
        allButton.setText("نمایش تمام حواله‌ها");
        root.addView(allButton);
        allButton.setOnClickListener(v -> loadRemittances());

        addTitle(root, "فهرست حواله‌ها");

        listLayout = new LinearLayout(this);
        listLayout.setOrientation(LinearLayout.VERTICAL);
        listLayout.setPadding(6, 8, 6, 8);
        listLayout.setBackgroundColor(LIST_DARK);
        root.addView(listLayout);

        loadCustomers();
        loadBrokers();
        selectBroker(getIntent().getLongExtra("preset_broker_id", 0));
        applyProfileCustomerPreset(direction.getSelectedItemPosition());
        loadRemittances();
        if (addFormOnly) {
            plusButton.setVisibility(View.GONE);
            formLayout.setVisibility(View.VISIBLE);
            for (int i = 3; i < root.getChildCount(); i++) {
                root.getChildAt(i).setVisibility(View.GONE);
            }
        }

        senderCustomer.setOnItemSelectedListener(
                new AdapterView.OnItemSelectedListener() {
                    @Override
                    public void onItemSelected(
                            AdapterView<?> parent, View view,
                            int position, long id) {
                        if (position > 0 &&
                                position < customerNames.size()) {
                            sender.setText(customerNames.get(position));
                        }
                    }

                    @Override
                    public void onNothingSelected(AdapterView<?> parent) {
                    }
                });

        receiverCustomer.setOnItemSelectedListener(
                new AdapterView.OnItemSelectedListener() {
                    @Override
                    public void onItemSelected(
                            AdapterView<?> parent, View view,
                            int position, long id) {
                        if (position > 0 &&
                                position < customerNames.size()) {
                            receiver.setText(customerNames.get(position));
                        }
                    }

                    @Override
                    public void onNothingSelected(AdapterView<?> parent) {
                    }
                });

        // Reapply presets after spinner listeners are attached so the selected customer's name is filled too.
        selectBroker(getIntent().getLongExtra("preset_broker_id", 0));
        applyProfileCustomerPreset(direction.getSelectedItemPosition());

    }

    private void takeRemittancePhoto() {
        try {
            File folder = new File(getExternalFilesDir(null), "remittance_photos");
            if (!folder.exists() && !folder.mkdirs()) {
                message("ساخت پوشه عکس انجام نشد");
                return;
            }
            File photo = new File(folder, "camera_" + System.currentTimeMillis() + ".jpg");
            cameraTempPath = photo.getAbsolutePath();
            Uri photoUri = FileProvider.getUriForFile(this,
                    getPackageName() + ".fileprovider", photo);
            Intent intent = new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(android.provider.MediaStore.EXTRA_OUTPUT, photoUri);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            startActivityForResult(intent, REQUEST_CAMERA_IMAGE);
        } catch (Exception e) {
            message("باز کردن کمره ممکن نشد: " + e.getMessage());
        }
    }

    private void chooseRemittancePhoto() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("image/*");
        startActivityForResult(intent, REQUEST_GALLERY_IMAGE);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (resultCode != RESULT_OK) {
            photoForRemittanceId = -1;
            return;
        }
        try {
            if (requestCode == REQUEST_GALLERY_IMAGE && data != null && data.getData() != null) {
                saveImageFromUri(data.getData());
            } else if (requestCode == REQUEST_CAMERA_IMAGE && cameraTempPath != null) {
                File cameraFile = new File(cameraTempPath);
                if (cameraFile.exists() && cameraFile.length() > 0) {
                    if (photoForRemittanceId > 0) {
                        db.setRemittanceImage(photoForRemittanceId, cameraTempPath);
                        photoForRemittanceId = -1;
                        message("عکس به حواله ذخیره شد");
                        loadRemittances();
                    } else {
                        remittanceImagePath = cameraTempPath;
                        showSelectedPhoto();
                        message("عکس گرفته شد");
                    }
                } else {
                    message("عکس کمره ذخیره نشد");
                }
            }
        } catch (Exception e) {
            message("ذخیره عکس انجام نشد: " + e.getMessage());
        }
    }

    private void saveImageFromUri(Uri uri) throws Exception {
        File folder = new File(getFilesDir(), "remittance_photos");
        if (!folder.exists()) folder.mkdirs();
        File destination = new File(folder, "photo_" + System.currentTimeMillis() + ".jpg");
        try (InputStream input = getContentResolver().openInputStream(uri);
             FileOutputStream output = new FileOutputStream(destination)) {
            if (input == null) throw new Exception("خواندن عکس ممکن نشد");
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
        }
        if (photoForRemittanceId > 0) {
            db.setRemittanceImage(photoForRemittanceId, destination.getAbsolutePath());
            photoForRemittanceId = -1;
            message("عکس به حواله ذخیره شد");
            loadRemittances();
        } else {
            remittanceImagePath = destination.getAbsolutePath();
            showSelectedPhoto();
            message("عکس انتخاب شد");
        }
    }

    private void showSelectedPhoto() {
        if (photoPreview == null) return;
        if (remittanceImagePath == null || remittanceImagePath.isEmpty()) {
            photoPreview.setImageDrawable(null);
            return;
        }
        Bitmap bitmap = BitmapFactory.decodeFile(remittanceImagePath);
        if (bitmap != null) photoPreview.setImageBitmap(bitmap);
        else photoPreview.setImageDrawable(null);
    }

    private void showLargePhoto(String path) {
        Bitmap bitmap = BitmapFactory.decodeFile(path);
        if (bitmap == null) {
            message("باز کردن عکس ممکن نشد");
            return;
        }
        ImageView image = new ImageView(this);
        image.setImageBitmap(bitmap);
        image.setAdjustViewBounds(true);
        new android.app.AlertDialog.Builder(this)
                .setView(image)
                .setPositiveButton("بستن", null)
                .show();
    }

    private String today() {
        return new SimpleDateFormat(
                "yyyy-MM-dd", Locale.getDefault()).format(new Date());
    }

    private void addTitle(LinearLayout layout, String text) {
        TextView title = new TextView(this);
        title.setText(text);
        title.setTextSize(20);
        title.setTextColor(Color.WHITE);
        title.setPadding(0, 18, 0, 10);
        layout.addView(title);
    }

    private void addText(LinearLayout layout, String text) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(15);
        view.setTextColor(Color.DKGRAY);
        layout.addView(view);
    }

    private EditText addInput(LinearLayout layout, String hint) {
        return addInput(layout, hint, false);
    }

    private EditText addInput(
            LinearLayout layout, String hint, boolean number) {

        EditText input = new EditText(this);
        input.setHint(hint);
        input.setSingleLine(true);

        if (number) {
            input.setInputType(
                    InputType.TYPE_CLASS_NUMBER |
                    InputType.TYPE_NUMBER_FLAG_DECIMAL |
                    InputType.TYPE_NUMBER_FLAG_SIGNED);
        }

        layout.addView(input);
        return input;
    }

    private Spinner addSpinner(LinearLayout layout, String[] items) {
        Spinner spinner = new Spinner(this);

        ArrayAdapter<String> adapter = new ArrayAdapter<>(
                this,
                android.R.layout.simple_spinner_item,
                items);

        adapter.setDropDownViewResource(
                android.R.layout.simple_spinner_dropdown_item);

        spinner.setAdapter(adapter);
        layout.addView(spinner);

        return spinner;
    }

    private void loadCustomers() {
        customerIds.clear();
        customerNames.clear();

        customerIds.add(0L);
        customerNames.add("بدون اتصال به حساب");

        try (Cursor cursor = db.getAllCustomers()) {
            while (cursor.moveToNext()) {
                customerIds.add(cursor.getLong(
                        cursor.getColumnIndexOrThrow("id")));

                customerNames.add(cursor.getString(
                        cursor.getColumnIndexOrThrow("name")));
            }
        }

        setCustomerSpinner(senderCustomer);
        setCustomerSpinner(receiverCustomer);
    }

    private void setCustomerSpinner(Spinner spinner) {
        ArrayAdapter<String> adapter = new ArrayAdapter<>(
                this,
                android.R.layout.simple_spinner_item,
                customerNames);

        adapter.setDropDownViewResource(
                android.R.layout.simple_spinner_dropdown_item);

        spinner.setAdapter(adapter);
    }

    private void loadBrokers() {
        brokerIds.clear();
        brokerNames.clear();

        brokerIds.add(0L);
        brokerNames.add("بدون صراف");

        try (Cursor cursor = db.getAllBrokers()) {
            while (cursor.moveToNext()) {
                brokerIds.add(cursor.getLong(
                        cursor.getColumnIndexOrThrow("id")));

                brokerNames.add(cursor.getString(
                        cursor.getColumnIndexOrThrow("name")));
            }
        }

        long presetBrokerId = getIntent().getLongExtra("preset_broker_id", 0);
        String presetBrokerName = getIntent().getStringExtra("preset_account_name");
        if (presetBrokerId > 0 && !brokerIds.contains(presetBrokerId)) {
            brokerIds.add(presetBrokerId);
            brokerNames.add(presetBrokerName == null || presetBrokerName.trim().isEmpty()
                    ? "صراف انتخاب‌شده" : presetBrokerName.trim());
        }

        ArrayAdapter<String> adapter = new ArrayAdapter<>(
                this,
                android.R.layout.simple_spinner_item,
                brokerNames);

        adapter.setDropDownViewResource(
                android.R.layout.simple_spinner_dropdown_item);

        brokerSpinner.setAdapter(adapter);
    }

    private long selectedCustomer(Spinner spinner) {
        int position = spinner.getSelectedItemPosition();

        if (position < 1 || position >= customerIds.size()) {
            return 0;
        }

        return customerIds.get(position);
    }

    private long selectedBroker() {
        int position = brokerSpinner.getSelectedItemPosition();

        if (position < 1 || position >= brokerIds.size()) {
            return 0;
        }

        return brokerIds.get(position);
    }

    private void saveRemittance() {
        try {
            String senderName = sender.getText().toString().trim();
            String receiverName = receiver.getText().toString().trim();
            String amountText = amount.getText().toString().trim();
            String trackingNumber = tracking.getText().toString().trim();

            if (senderName.isEmpty()) {
                sender.setError("نام فرستنده را وارد کنید");
                return;
            }

            if (receiverName.isEmpty()) {
                receiver.setError("نام گیرنده را وارد کنید");
                return;
            }

            if (amountText.isEmpty()) {
                amount.setError("مبلغ حواله را وارد کنید");
                return;
            }

            double amountValue = Double.parseDouble(amountText);

            double originAmountValue =
                    originAmount.getText().toString().trim().isEmpty()
                            ? 0 : Double.parseDouble(
                                    originAmount.getText().toString().trim());

            double rateValue = 1;

            double feeValue = fee.getText().toString().trim().isEmpty()
                    ? 0 : Double.parseDouble(
                            fee.getText().toString().trim());

            if (amountValue <= 0 || originAmountValue < 0 || feeValue < 0) {
                message(
                        "مبلغ و نرخ باید مثبت و کارمزد صفر یا بیشتر باشد");
                return;
            }

            double paymentAmount = originAmountValue;

            String dateValue = date.getText().toString().trim();

            if (dateValue.isEmpty()) {
                dateValue = today();
            }

            String directionValue =
                    direction.getSelectedItemPosition() == 0
                            ? "OUTGOING" : "INCOMING";

            long senderId = selectedCustomer(senderCustomer);
            long receiverId = selectedCustomer(receiverCustomer);
            long brokerId = selectedBroker();
            long presetBrokerId = getIntent().getLongExtra("preset_broker_id", 0);
            if (presetBrokerId > 0) brokerId = presetBrokerId;

            String currencyValue =
                    currency.getSelectedItem().toString();

            String paymentCurrencyValue =
                    originCurrency.getSelectedItem().toString();

            String feeCurrencyValue =
                    feeCurrency.getSelectedItem().toString();

            if ("OUTGOING".equals(directionValue)) {
                int outgoingNumber;
                if (editingId == -1) {
                    outgoingNumber = db.getNextOutgoingRemittanceNumber(brokerId);
                } else {
                    long oldBrokerId = db.getRemittanceBrokerId(editingId);
                    if (oldBrokerId == brokerId && trackingNumber.matches("\\d+")) {
                        outgoingNumber = Integer.parseInt(trackingNumber);
                    } else {
                        outgoingNumber = db.getNextOutgoingRemittanceNumber(brokerId);
                    }
                }
                trackingNumber = "OUT-" + brokerId + "-" + outgoingNumber;
                tracking.setText(String.valueOf(outgoingNumber));
            } else if (trackingNumber.isEmpty() || trackingNumber.startsWith("OUT-")) {
                trackingNumber = "HK-" + UUID.randomUUID().toString()
                        .substring(0, 8).toUpperCase(Locale.ROOT);
                tracking.setText(trackingNumber);
            }

            if (editingId == -1) {

                long result = db.addRemittance(
                        trackingNumber,
                        directionValue,
                        senderName,
                        "",
                        receiverName,
                        "",
                        originCity.getText().toString().trim(),
                        city.getText().toString().trim(),
                        amountValue,
                        currencyValue,
                        rateValue,
                        feeValue,
                        feeCurrencyValue,
                        dateValue,
                        note.getText().toString().trim(),
                        senderId,
                        receiverId,
                        brokerId,
                        paymentCurrencyValue,
                        paymentAmount
                );

                if (result != -1) {
                    if ("INCOMING".equals(directionValue)) {
                        db.setRemittanceImage(result, remittanceImagePath);
                    }
                    message("حواله ثبت شد. نمبر: " + displayTrackingNumber(trackingNumber, directionValue));
                    if (addFormOnly) { finish(); return; }
                    clearForm();
                    loadRemittances();
                } else {
                    message("ثبت حواله انجام نشد. نمبر را بررسی کنید");
                }

            } else {

                boolean success = db.updateRemittance(
                        editingId,
                        trackingNumber,
                        directionValue,
                        senderName,
                        "",
                        receiverName,
                        "",
                        originCity.getText().toString().trim(),
                        city.getText().toString().trim(),
                        amountValue,
                        currencyValue,
                        rateValue,
                        feeValue,
                        feeCurrencyValue,
                        dateValue,
                        note.getText().toString().trim(),
                        senderId,
                        receiverId,
                        brokerId,
                        paymentCurrencyValue,
                        paymentAmount
                );

                if (success) {
                    if ("INCOMING".equals(directionValue)) {
                        db.setRemittanceImage(editingId, remittanceImagePath);
                    }
                    message("حواله و حساب‌ها اصلاح شد");
                    clearForm();
                    loadRemittances();
                } else {
                    message("ویرایش انجام نشد. نمبر حواله را بررسی کنید");
                }
            }

        } catch (Exception e) {
            message("خطا: " + e.getMessage());
        }
    }

    private void searchRemittances() {
        String query = search.getText().toString().trim();

        if (query.isEmpty()) {
            loadRemittances();
            return;
        }

        try (Cursor cursor = db.searchRemittances(query)) {
            showCursorResults(cursor);
        } catch (Exception e) {
            message("خطا در جستجو: " + e.getMessage());
        }
    }

    private void loadRemittances() {
        try (Cursor cursor = db.getAllRemittances()) {
            showCursorResults(cursor);
        } catch (Exception e) {
            message("خطا در دریافت حواله‌ها: " + e.getMessage());
        }
    }

    private void showCursorResults(Cursor cursor) {
        listLayout.removeAllViews();

        if (cursor == null || !cursor.moveToFirst()) {
            addText(listLayout, "حواله‌ای پیدا نشد");
            return;
        }

        do {
            showRemittance(cursor);
        } while (cursor.moveToNext());
    }

    private void showRemittance(Cursor cursor) {
        long id = cursor.getLong(
                cursor.getColumnIndexOrThrow("id"));

        String storedTrackingNumber = getString(cursor, "tracking_number");
        String dir = getString(cursor, "direction");
        String trackingNumber = displayTrackingNumber(storedTrackingNumber, dir);
        String senderName = getString(cursor, "sender_name");
        String receiverName = getString(cursor, "receiver_name");
        String currencyCode = getString(cursor, "currency_code");

        String originCurrencyCode =
                getString(cursor, "payment_currency_code");

        String feeCode = getString(cursor, "fee_currency_code");
        String currentStatus = getString(cursor, "status");
        String dateValue = getString(cursor, "date");

        long brokerId = cursor.getLong(
                cursor.getColumnIndexOrThrow("broker_id"));

        String brokerName = getBrokerName(brokerId);

        double amountValue = cursor.getDouble(
                cursor.getColumnIndexOrThrow("amount"));

        double paymentAmount = cursor.getDouble(
                cursor.getColumnIndexOrThrow("payment_amount"));

        double feeValue = cursor.getDouble(
                cursor.getColumnIndexOrThrow("fee"));

        String details =
                "نمبر حواله: " + trackingNumber +
                "\nنوع: " + ("OUTGOING".equals(dir)
                        ? "ارسالی" : "دریافتی") +
                "\nفرستنده: " + senderName +
                "\nگیرنده: " + receiverName +
                "\nصراف: " + brokerName +
                "\nمبدأ حواله: " + getString(cursor, "source_city") +
                "\nمقصد حواله: " + getString(cursor, "destination_city") +
                "\nمبلغ حواله: " + amountValue + " " + currencyCode +
                "\nکارمزد: " + feeValue + " " + feeCode +
                "\nتاریخ: " + dateValue +
                "\nوضعیت: " + statusText(currentStatus);

        if (paymentAmount > 0) {
            details += "\nمبلغ مبدأ: " + paymentAmount +
                    " " + originCurrencyCode;
        }

        String noteValue = getString(cursor, "note");
        if (!noteValue.trim().isEmpty()) {
            details += "\nیادداشت: " + noteValue;
        }

        TextView item = new TextView(this);
        item.setText(details);
        item.setTextSize(16);
        item.setTextColor(Color.WHITE);
        item.setPadding(14, 14, 14, 14);
        android.graphics.drawable.GradientDrawable remittanceCard = new android.graphics.drawable.GradientDrawable();
        remittanceCard.setColor(CARD_DARK);
        remittanceCard.setCornerRadius(24f);
        remittanceCard.setStroke(2, BORDER);
        item.setBackground(remittanceCard);
        listLayout.addView(item);

        Button share = new Button(this);
        share.setText("اشتراک حواله");
        listLayout.addView(share);
        String shareDate = dateValue == null ? "" : dateValue.trim();
        String solarDate = toJalaliDate(shareDate);
        String gregorianDate = shareDate.length() >= 10 ? shareDate.substring(0, 10) : shareDate;
        String dateText = solarDate.isEmpty()
                ? "تاریخ: " + gregorianDate
                : "تاریخ: " + solarDate + "\n       " + gregorianDate;
        String currencyName = getPersianCurrencyName(currencyCode);
        String shareText = dateText +
                "\nحواله: " + trackingNumber +
                "\nفرستنده: " + senderName +
                "\nگیرنده: " + receiverName +
                "\nمبدأ حواله: " + getString(cursor, "source_city") +
                "\nمقصد حواله: " + getString(cursor, "destination_city") +
                "\nمبلغ حواله: " + amountValue + " " + currencyName;
        share.setOnClickListener(v -> {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("text/plain");
            intent.putExtra(Intent.EXTRA_SUBJECT, "مشخصات حواله " + trackingNumber);
            intent.putExtra(Intent.EXTRA_TEXT, shareText);
            startActivity(Intent.createChooser(intent, "اشتراک حواله از طریق"));
        });

        String savedImage = getString(cursor, "image_path");
        if (!savedImage.isEmpty()) {
            ImageView savedPreview = new ImageView(this);
            savedPreview.setAdjustViewBounds(true);
            savedPreview.setMaxHeight(360);
            savedPreview.setScaleType(ImageView.ScaleType.FIT_CENTER);
            Bitmap savedBitmap = BitmapFactory.decodeFile(savedImage);
            if (savedBitmap != null) {
                savedPreview.setImageBitmap(savedBitmap);
                listLayout.addView(savedPreview);
                savedPreview.setOnClickListener(v -> showLargePhoto(savedImage));
            }
        }

        Button edit = new Button(this);
        edit.setText("ویرایش حواله");
        listLayout.addView(edit);
        edit.setOnClickListener(v -> editRemittance(id));

        Spinner statusSpinner = addSpinner(listLayout,
                new String[]{"در انتظار", "پرداخت شده", "لغو شده"});

        if ("PAID".equals(currentStatus)) {
            statusSpinner.setSelection(1);
        } else if ("CANCELLED".equals(currentStatus)) {
            statusSpinner.setSelection(2);
        }

        Button update = new Button(this);
        update.setText("ثبت تغییر وضعیت");
        listLayout.addView(update);

        update.setOnClickListener(v -> {
            String newStatus;
            int selected = statusSpinner.getSelectedItemPosition();

            if (selected == 1) {
                newStatus = "PAID";
            } else if (selected == 2) {
                newStatus = "CANCELLED";
            } else {
                newStatus = "PENDING";
            }

            boolean ok = db.updateRemittanceStatus(id, newStatus);

            message(ok ? "وضعیت حواله تغییر کرد"
                    : "تغییر وضعیت انجام نشد");

            loadRemittances();
            if (ok && "INCOMING".equals(dir) && "PAID".equals(newStatus)) {
                showPaidIncomingPhotoDialog(id);
            }
        });

        View line = new View(this);
        line.setBackgroundColor(BORDER);

        LinearLayout.LayoutParams params =
                new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT, 2);

        params.setMargins(0, 18, 0, 18);
        listLayout.addView(line, params);
    }

    private String getPersianCurrencyName(String code) {
        if (code == null) return "";
        switch (code.toUpperCase(Locale.US)) {
            case "USD": return "دالر";
            case "AFN": return "افغانی";
            case "PKR": return "کلدار";
            case "IRR": return "تومان";
            case "SAR": return "ریال سعودی";
            case "TRY": return "لیره ترکی";
            default: return code;
        }
    }

    private String toJalaliDate(String value) {
        if (value == null || value.length() < 10) return "";
        try {
            String[] parts = value.substring(0, 10).split("-");
            int gy = Integer.parseInt(parts[0]);
            int gm = Integer.parseInt(parts[1]);
            int gd = Integer.parseInt(parts[2]);
            int[] gdm = {31,28,31,30,31,30,31,31,30,31,30,31};
            int gy2 = gy - 1600;
            int gm2 = gm - 1;
            int gd2 = gd - 1;
            int dayNo = 365 * gy2 + (gy2 + 3) / 4 - (gy2 + 99) / 100
                    + (gy2 + 399) / 400;
            for (int i = 0; i < gm2; i++) dayNo += gdm[i];
            if (gm2 > 1 && ((gy % 4 == 0 && gy % 100 != 0) || gy % 400 == 0)) dayNo++;
            dayNo += gd2;
            int jDayNo = dayNo - 79;
            int jNp = jDayNo / 12053;
            jDayNo %= 12053;
            int jy = 979 + 33 * jNp + 4 * (jDayNo / 1461);
            jDayNo %= 1461;
            if (jDayNo >= 366) {
                jy += (jDayNo - 1) / 365;
                jDayNo = (jDayNo - 1) % 365;
            }
            int jm, jd;
            if (jDayNo < 186) {
                jm = 1 + jDayNo / 31;
                jd = 1 + jDayNo % 31;
            } else {
                jm = 7 + (jDayNo - 186) / 30;
                jd = 1 + (jDayNo - 186) % 30;
            }
            return String.format(Locale.US, "%04d-%02d-%02d", jy, jm, jd);
        } catch (Exception ex) {
            return "";
        }
    }

    private void showPaidIncomingPhotoDialog(long remittanceId) {
        new AlertDialog.Builder(this)
                .setTitle("عکس حواله دریافتی")
                .setMessage("آیا می‌خواهید عکس رسید پرداخت یا تذکره شخص را ضمیمه کنید؟ (اختیاری)")
                .setPositiveButton("گرفتن عکس با کمره", (dialog, which) -> {
                    photoForRemittanceId = remittanceId;
                    takeRemittancePhoto();
                })
                .setNeutralButton("انتخاب از گالری", (dialog, which) -> {
                    photoForRemittanceId = remittanceId;
                    chooseRemittancePhoto();
                })
                .setNegativeButton("فعلاً نه", (dialog, which) -> photoForRemittanceId = -1)
                .show();
    }

    private String getBrokerName(long brokerId) {
        if (brokerId <= 0) {
            return "بدون صراف";
        }

        try (Cursor cursor = db.getAllBrokers()) {
            while (cursor.moveToNext()) {
                long id = cursor.getLong(
                        cursor.getColumnIndexOrThrow("id"));

                if (id == brokerId) {
                    return cursor.getString(
                            cursor.getColumnIndexOrThrow("name"));
                }
            }
        }

        return "بدون صراف";
    }

    private void editRemittance(long id) {
        try (Cursor cursor = db.getRemittanceById(id)) {
            if (cursor == null || !cursor.moveToFirst()) {
                message("حواله پیدا نشد");
                return;
            }

            editingId = id;
            formLayout.setVisibility(View.VISIBLE);

            tracking.setText(displayTrackingNumber(
                    getString(cursor, "tracking_number"),
                    getString(cursor, "direction")));

            direction.setSelection(
                    "INCOMING".equals(getString(cursor, "direction"))
                            ? 1 : 0);

            sender.setText(getString(cursor, "sender_name"));
            receiver.setText(getString(cursor, "receiver_name"));

            originCity.setText(getString(cursor, "source_city"));
            city.setText(getString(cursor, "destination_city"));

            amount.setText(String.valueOf(cursor.getDouble(
                    cursor.getColumnIndexOrThrow("amount"))));

            originAmount.setText(String.valueOf(cursor.getDouble(
                    cursor.getColumnIndexOrThrow("payment_amount"))));

            fee.setText(String.valueOf(cursor.getDouble(
                    cursor.getColumnIndexOrThrow("fee"))));

            date.setText(getString(cursor, "date"));
            note.setText(getString(cursor, "note"));
            remittanceImagePath = getString(cursor, "image_path");
            showSelectedPhoto();

            selectSpinner(
                    currency,
                    getString(cursor, "currency_code"));

            selectSpinner(
                    originCurrency,
                    getString(cursor, "payment_currency_code"));

            selectSpinner(
                    feeCurrency,
                    getString(cursor, "fee_currency_code"));

            long senderId = cursor.getLong(
                    cursor.getColumnIndexOrThrow("sender_customer_id"));

            long receiverId = cursor.getLong(
                    cursor.getColumnIndexOrThrow("receiver_customer_id"));

            long brokerId = cursor.getLong(
                    cursor.getColumnIndexOrThrow("broker_id"));

            selectCustomer(senderCustomer, senderId);
            selectCustomer(receiverCustomer, receiverId);
            selectBroker(brokerId);

            saveButton.setText("ذخیره تغییرات حواله");

            message("حواله برای ویرایش آماده شد");

        } catch (Exception e) {
            message("خطا در باز کردن حواله: " + e.getMessage());
        }
    }

    private void applyProfileCustomerPreset(int directionPosition) {
        long customerId=getIntent().getLongExtra("preset_customer_id",0);
        if(customerId<=0)return;
        Spinner target=directionPosition==1?receiverCustomer:senderCustomer;
        selectCustomer(target,customerId);
    }

    private void selectBroker(long brokerId) {
        if (brokerId <= 0 || brokerSpinner == null) {
            if (brokerSpinner != null) brokerSpinner.setSelection(0);
            return;
        }
        for (int i = 0; i < brokerIds.size(); i++) {
            if (brokerIds.get(i) != null && brokerIds.get(i).longValue() == brokerId) {
                final int position = i;
                brokerSpinner.post(() -> brokerSpinner.setSelection(position));
                return;
            }
        }
        brokerSpinner.setSelection(0);
    }

    private String displayTrackingNumber(String stored, String directionValue) {
        if ("OUTGOING".equals(directionValue) && stored != null && stored.startsWith("OUT-")) {
            int lastDash = stored.lastIndexOf('-');
            if (lastDash >= 0 && lastDash + 1 < stored.length()) {
                return stored.substring(lastDash + 1);
            }
        }
        return stored == null ? "" : stored;
    }

    private String getString(Cursor cursor, String column) {
        int index = cursor.getColumnIndexOrThrow(column);
        String value = cursor.getString(index);
        return value == null ? "" : value;
    }

    private void selectSpinner(Spinner spinner, String value) {
        for (int i = 0; i < spinner.getCount(); i++) {
            if (spinner.getItemAtPosition(i).toString().equals(value)) {
                spinner.setSelection(i);
                return;
            }
        }
    }

    private void selectCustomer(Spinner spinner, long customerId) {
        for (int i = 0; i < customerIds.size(); i++) {
            if (customerIds.get(i) == customerId) {
                spinner.setSelection(i);
                return;
            }
        }

        spinner.setSelection(0);
    }

    private String statusText(String status) {
        if ("PAID".equals(status)) {
            return "پرداخت شده";
        }

        if ("CANCELLED".equals(status)) {
            return "لغو شده";
        }

        return "در انتظار";
    }

    private void clearForm() {
        editingId = -1;

        tracking.setText("");
        sender.setText("");
        receiver.setText("");
        originCity.setText("");
        city.setText("");
        amount.setText("");
        originAmount.setText("");
        fee.setText("");
        note.setText("");
        remittanceImagePath = null;
        if (photoPreview != null) photoPreview.setImageDrawable(null);

        date.setText(today());

        direction.setSelection(0);
        currency.setSelection(0);
        originCurrency.setSelection(0);
        feeCurrency.setSelection(1);

        senderCustomer.setSelection(0);
        receiverCustomer.setSelection(0);
        brokerSpinner.setSelection(0);

        saveButton.setText("ثبت حواله");

    }

    private void message(String text) {
        Toast.makeText(
                this,
                text,
                Toast.LENGTH_LONG).show();
    }

    @Override
    protected void onResume() {
        super.onResume();

        if (db != null && brokerSpinner != null && !addFormOnly) {
            loadBrokers();
            if (listLayout != null) loadRemittances();
        }
    }

    @Override
    protected void onDestroy() {
        if (db != null) {
            db.close();
        }

        super.onDestroy();
    }
}
