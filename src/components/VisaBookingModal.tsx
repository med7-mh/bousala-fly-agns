import React, { useState } from "react";
import {
  X,
  Search,
  RefreshCw,
  ScanLine,
  UserPlus,
  CreditCard,
} from "lucide-react";
import { useStore, Customer } from "../store/useStore";
import toast from "react-hot-toast";
import SmartDocumentScanner, {
  SmartScanResult,
} from "./SmartDocumentScanner";

interface VisaBookingModalProps {
  onClose: () => void;
  language?: string;
  initialScanMode?: boolean;
}

export default function VisaBookingModal({
  onClose,
  language = "ar",
  initialScanMode = false,
}: VisaBookingModalProps) {
  const {
    customers,
    suppliers,
    addBooking,
    addCustomer,
    updateCustomer,
    addTransaction,
    activeStaff,
    customPaymentMethods,
  } = useStore();

  const basePaymentMethodsList = [
    { id: "cash", label: language === "ar" ? "نقدي" : "Cash" },
    { id: "bankily", label: language === "ar" ? "بنكيلي" : "Bankily" },
    { id: "masrivi", label: language === "ar" ? "مصرفي" : "Masrivi" },
    { id: "sedad", label: language === "ar" ? "سداد" : "Sedad" },
  ];

  const paymentMethodsList = [
    ...basePaymentMethodsList,
    ...(customPaymentMethods || []).map((method) => ({
      id: method,
      label: method,
    })),
  ];

  const [scannedResult, setScannedResult] = useState<SmartScanResult | null>(
    null,
  );
  const [isManualEntry, setIsManualEntry] = useState(false);
  const [manualGivenNames, setManualGivenNames] = useState("");
  const [manualSurname, setManualSurname] = useState("");
  const [manualPassport, setManualPassport] = useState("");
  const [manualPhone, setManualPhone] = useState("");

  // Form State
  const [customerId, setCustomerId] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");

  const [supplierId, setSupplierId] = useState("");
  const [description, setDescription] = useState(
    language === "fr" ? "Visa" : "تأشيرة",
  );
  const [costPrice, setCostPrice] = useState<number | "">("");
  const [sellingPrice, setSellingPrice] = useState<number | "">("");
  const [advancePayment, setAdvancePayment] = useState<number | "">("");
  const [paymentMethod, setPaymentMethod] = useState("cash");

  const [isSubmitting, setIsSubmitting] = useState(false);

  const filteredCustomers = customers
    .filter(
      (c) =>
        c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
        c.phone?.includes(customerSearch) ||
        c.passport_number?.toLowerCase().includes(customerSearch.toLowerCase()) ||
        c.national_id?.toLowerCase().includes(customerSearch.toLowerCase()),
    )
    .slice(0, 5);

  const visaSuppliers = suppliers;

  const handleScanResult = (result: SmartScanResult) => {
    setScannedResult(result);
    setIsManualEntry(false);

    if (result.matchedCustomer) {
      setCustomerId(result.matchedCustomer.id);
      setCustomerSearch(result.matchedCustomer.name);
    } else {
      setCustomerId("new");
      setCustomerSearch("");
    }
  };

  const handleClearScan = () => {
    setScannedResult(null);
    setCustomerId("");
    setCustomerSearch("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!costPrice || !sellingPrice) {
      toast.error(
        language === "fr"
          ? "Veuillez saisir les prix"
          : "الرجاء تعبئة الأسعار",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      let finalCustomerId = customerId;

      if (customerId === "new" || isManualEntry) {
        if (isManualEntry && (!manualGivenNames || !manualSurname)) {
          toast.error(
            language === "fr"
              ? "Veuillez saisir le prénom et le nom"
              : "الرجاء إدخال الاسم الأول واسم العائلة",
          );
          setIsSubmitting(false);
          return;
        }

        const ext = scannedResult?.extractedData;
        const customerName = isManualEntry
          ? `${manualGivenNames} ${manualSurname}`.trim()
          : (
              ext?.fullNameArabic ||
              ext?.fullNameEnglish ||
              `${ext?.givenNames || ""} ${ext?.surname || ""}`
            ).trim();

        const docNum = isManualEntry
          ? manualPassport
          : ext?.documentNumber || "";
        const isNationalId = ext?.documentType === "national_id";
        const phone = isManualEntry ? manualPhone : "";

        const newCust = await addCustomer({
          name: customerName || (language === "fr" ? "Nouveau client" : "عميل جديد"),
          phone,
          email: "",
          passport_number: !isNationalId ? docNum || undefined : undefined,
          national_id: isNationalId ? docNum || undefined : undefined,
          birth_date: ext?.dob || undefined,
          gender: ext?.gender || undefined,
          nationality: ext?.nationality || undefined,
          passport_expiry: ext?.expiryDate || undefined,
          notes: isManualEntry
            ? "تم إضافة العميل يدوياً"
            : "تم الإنشاء تلقائياً عبر الماسح الذكي",
        });

        if (newCust) {
          finalCustomerId = newCust.id;
        } else {
          toast.error(
            language === "fr" ? "Échec de création du client" : "فشل إنشاء العميل",
          );
          setIsSubmitting(false);
          return;
        }
      } else if (finalCustomerId && scannedResult?.extractedData) {
        // Automatically update any missing fields on existing matched customer
        const existing = customers.find((c) => c.id === finalCustomerId);
        if (existing) {
          const ext = scannedResult.extractedData;
          const updates: Partial<Customer> = {};
          const isNationalId = ext.documentType === "national_id";

          if (ext.documentNumber) {
            if (isNationalId && !existing.national_id) {
              updates.national_id = ext.documentNumber;
            } else if (!isNationalId && !existing.passport_number) {
              updates.passport_number = ext.documentNumber;
            }
          }
          if (ext.dob && !existing.birth_date) updates.birth_date = ext.dob;
          if (ext.gender && !existing.gender) updates.gender = ext.gender;
          if (ext.nationality && !existing.nationality)
            updates.nationality = ext.nationality;
          if (ext.expiryDate && !existing.passport_expiry)
            updates.passport_expiry = ext.expiryDate;

          if (Object.keys(updates).length > 0) {
            await updateCustomer(existing.id, updates);
          }
        }
      }

      const ext = scannedResult?.extractedData;
      const bookingData = {
        customer_id: finalCustomerId,
        supplier_id: supplierId || undefined,
        type: "visa" as const,
        description: description,
        cost_price: Number(costPrice),
        selling_price: Number(sellingPrice),
        status: "pending" as const,
        national_id:
          ext?.documentType === "national_id" ? ext.documentNumber : undefined,
      };

      const newBooking = await addBooking(bookingData);

      if (newBooking && advancePayment && Number(advancePayment) > 0) {
        await addTransaction({
          booking_id: newBooking.id,
          type: "income",
          amount: Number(advancePayment),
          description: `دفعة مقدمة - تأشيرة - ${activeStaff ? " الموظف: " + activeStaff.name : ""}`,
          payment_method: paymentMethod,
          date: new Date().toISOString(),
        });
      }

      toast.success(
        language === "fr"
          ? "Visa émis avec succès"
          : "تمت إضافة التأشيرة بنجاح",
      );
      onClose();
    } catch (error) {
      console.error(error);
      toast.error(language === "fr" ? "Une erreur est survenue" : "حدث خطأ");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-800/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      dir={language === "ar" ? "rtl" : "ltr"}
    >
      <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="bg-slate-800 p-4 sm:p-5 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <div className="bg-blue-500/20 p-2 rounded-lg text-blue-300">
              <ScanLine className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <h3 className="text-lg sm:text-xl font-bold text-white">
                {language === "fr" ? "Émission de Visa" : "إصدار تأشيرة السفر"}
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                {language === "fr"
                  ? "Scannez le passeport ou la pièce d'identité via PC, mobile (QR), collage ou lecteur MRZ"
                  : "سجل التأشيرة أو امسح الجواز/الهوية بالذكاء الاصطناعي أو الهاتف (QR) أو Ctrl+V"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-700 text-slate-300 hover:bg-slate-600 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 space-y-6">
          {/* 5-Channel Smart Document Scanner */}
          <SmartDocumentScanner
            language={language}
            customers={customers}
            initialScanMode={initialScanMode}
            scannedResult={scannedResult}
            onResult={handleScanResult}
            onClear={handleClearScan}
            onFallbackManual={() => setIsManualEntry(true)}
          />

          <form id="visa-form" onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Customer Section */}
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                <div className="flex items-center gap-2 mb-4">
                  <UserPlus className="w-5 h-5 text-emerald-500" />
                  <h4 className="font-bold text-slate-800">
                    {language === "fr"
                      ? "Informations du Client"
                      : "بيانات العميل"}
                  </h4>
                </div>

                {scannedResult ? (
                  <div className="space-y-3 bg-slate-50 border border-slate-200 p-4 rounded-xl text-sm">
                    <div className="font-semibold text-slate-700">
                      {scannedResult.matchedCustomer
                        ? language === "fr"
                          ? "Client lié automatiquement :"
                          : "تم ربط العميل تلقائياً:"
                        : language === "fr"
                          ? "Nouveau client prêt à être enregistré :"
                          : "عميل جديد جاهز للحفظ:"}
                    </div>
                    <div className="font-bold text-slate-900 text-base">
                      {scannedResult.matchedCustomer?.name ||
                        scannedResult.extractedData.fullNameArabic ||
                        scannedResult.extractedData.fullNameEnglish ||
                        `${scannedResult.extractedData.givenNames} ${scannedResult.extractedData.surname}`.trim()}
                    </div>
                    <div className="text-xs text-slate-500 font-mono" dir="ltr">
                      {scannedResult.extractedData.documentNumber}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="relative">
                      <Search
                        className={`w-4 h-4 absolute ${language === "ar" ? "right-3" : "left-3"} top-1/2 -translate-y-1/2 text-slate-400`}
                      />
                      <input
                        type="text"
                        placeholder={
                          language === "fr"
                            ? "Rechercher un client existant..."
                            : "ابحث لاختيار عميل موجود..."
                        }
                        value={customerSearch}
                        onChange={(e) => {
                          setCustomerSearch(e.target.value);
                          setCustomerId("");
                        }}
                        className={`w-full ${language === "ar" ? "pl-3 pr-9" : "pr-3 pl-9"} py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500`}
                      />
                    </div>
                    {customerSearch && !customerId && (
                      <div className="border border-slate-200 rounded-lg max-h-40 overflow-y-auto">
                        {filteredCustomers.length > 0 ? (
                          filteredCustomers.map((c) => (
                            <div
                              key={c.id}
                              onClick={() => {
                                setCustomerId(c.id);
                                setCustomerSearch(c.name);
                              }}
                              className="p-3 border-b border-slate-100 hover:bg-emerald-50 cursor-pointer text-sm"
                            >
                              <div className="font-semibold">{c.name}</div>
                              {(c.passport_number || c.national_id) && (
                                <div className="text-xs text-slate-500">
                                  {c.passport_number
                                    ? `${language === "fr" ? "Passeport :" : "جواز:"} ${c.passport_number}`
                                    : `${language === "fr" ? "NNI :" : "هوية:"} ${c.national_id}`}
                                </div>
                              )}
                            </div>
                          ))
                        ) : (
                          <div className="p-3 text-sm text-slate-500 text-center">
                            {language === "fr"
                              ? "Aucun résultat"
                              : "لا توجد نتائج"}
                          </div>
                        )}
                      </div>
                    )}

                    {!customerSearch && !customerId && !isManualEntry && (
                      <div className="text-center p-4 border border-dashed border-slate-300 rounded-lg text-slate-500 text-sm bg-slate-50">
                        {language === "fr"
                          ? "Sélectionnez un client ou utilisez le scanner ci-dessus"
                          : "الرجاء اختيار العميل للبدء أو استخدم الماسح الذكي بالأعلى"}
                        <div className="mt-4 border-t border-slate-200 pt-3">
                          <button
                            type="button"
                            onClick={() => setIsManualEntry(true)}
                            className="text-blue-600 font-semibold text-sm hover:underline"
                          >
                            {language === "fr"
                              ? "+ Ajouter un client manuellement"
                              : "+ إضافة عميل جديد يدوياً"}
                          </button>
                        </div>
                      </div>
                    )}

                    {isManualEntry && (
                      <div className="space-y-3 bg-blue-50 border border-blue-200 p-4 rounded-xl relative">
                        <button
                          type="button"
                          onClick={() => setIsManualEntry(false)}
                          className={`absolute top-3 ${language === "ar" ? "left-3" : "right-3"} text-slate-500 hover:text-slate-700`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                        <div className="font-bold text-blue-900 border-b border-blue-200 pb-2 mb-2">
                          {language === "fr"
                            ? "Ajouter les données client manuellement"
                            : "إضافة بيانات العميل يدوياً"}
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs text-slate-600 block mb-1">
                              {language === "fr"
                                ? "Prénom *"
                                : "الاسم الأول *"}
                            </label>
                            <input
                              type="text"
                              placeholder={
                                language === "fr" ? "Mohamed..." : "محمد..."
                              }
                              value={manualGivenNames}
                              onChange={(e) =>
                                setManualGivenNames(e.target.value)
                              }
                              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                              required
                            />
                          </div>
                          <div>
                            <label className="text-xs text-slate-600 block mb-1">
                              {language === "fr"
                                ? "Nom de famille *"
                                : "اسم العائلة *"}
                            </label>
                            <input
                              type="text"
                              placeholder={
                                language === "fr" ? "Fall..." : "الغامدي..."
                              }
                              value={manualSurname}
                              onChange={(e) => setManualSurname(e.target.value)}
                              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                              required
                            />
                          </div>
                        </div>
                        <div>
                          <label className="text-xs text-slate-600 block mb-1">
                            {language === "fr"
                              ? "N° Passeport / NNI"
                              : "رقم الجواز / الهوية"}
                          </label>
                          <input
                            type="text"
                            placeholder="A12345678"
                            value={manualPassport}
                            onChange={(e) => setManualPassport(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                            dir="ltr"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-slate-600 block mb-1">
                            {language === "fr" ? "N° Téléphone" : "رقم الجوال"}
                          </label>
                          <input
                            type="text"
                            placeholder="46000000"
                            value={manualPhone}
                            onChange={(e) => setManualPhone(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                            dir="ltr"
                          />
                        </div>
                      </div>
                    )}

                    {customerId && customerId !== "new" && (
                      <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 rounded-lg flex justify-between items-center text-sm font-semibold">
                        <span>
                          {language === "fr" ? "Client :" : "العميل:"}{" "}
                          {customerSearch}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomerId("");
                            setCustomerSearch("");
                          }}
                          className="text-emerald-600 hover:text-emerald-900 bg-emerald-100 px-2 py-0.5 rounded"
                        >
                          {language === "fr" ? "Changer" : "تغيير"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Financial Section */}
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2 mb-4">
                  <CreditCard className="w-5 h-5 text-purple-500" />
                  <h4 className="font-bold text-slate-800">
                    {language === "fr"
                      ? "Détails Financiers"
                      : "بيانات العملية المالية"}
                  </h4>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {language === "fr"
                      ? "Fournisseur (Ambassade / Agent)"
                      : "المورد ( السفارة / الوكيل )"}
                  </label>
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 bg-white"
                  >
                    <option value="">
                      {language === "fr"
                        ? "-- Choisir le fournisseur --"
                        : "-- اختر المورد --"}
                    </option>
                    {visaSuppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {language === "fr"
                      ? "Description du visa (Type / N°)"
                      : "بيان التأشيرة (أرقام التأشيرة أو نوعها)"}
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500"
                    placeholder={
                      language === "fr"
                        ? "Ex: Visa travail, Visa tourisme..."
                        : "مثال: تأشيرة عمل - السعودية..."
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-red-600 mb-1">
                      {language === "fr"
                        ? "Prix d'achat (Coût) *"
                        : "سعر التكلفة *"}
                    </label>
                    <input
                      type="number"
                      required
                      min="0"
                      value={costPrice}
                      onChange={(e) =>
                        setCostPrice(
                          e.target.value ? Number(e.target.value) : "",
                        )
                      }
                      className="w-full px-3 py-2 border border-red-200 bg-red-50 focus:bg-white rounded-lg text-sm focus:ring-2 focus:ring-red-500 text-left"
                      dir="ltr"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-emerald-600 mb-1">
                      {language === "fr" ? "Prix de vente *" : "سعر البيع *"}
                    </label>
                    <input
                      type="number"
                      required
                      min="0"
                      value={sellingPrice}
                      onChange={(e) =>
                        setSellingPrice(
                          e.target.value ? Number(e.target.value) : "",
                        )
                      }
                      className="w-full px-3 py-2 border border-emerald-200 bg-emerald-50 focus:bg-white rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 text-left"
                      dir="ltr"
                    />
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mt-2">
                  <div className="flex justify-between items-center mb-3">
                    <label className="text-sm font-bold text-slate-700">
                      {language === "fr"
                        ? "Acompte perçu maintenant"
                        : "استلام دفعة مقدمة الآن (عربون)"}
                    </label>
                  </div>
                  <div className="grid grid-cols-5 gap-3">
                    <div className="col-span-3">
                      <input
                        type="number"
                        min="0"
                        placeholder={
                          language === "fr" ? "Montant reçu" : "المبلغ المستلم"
                        }
                        value={advancePayment}
                        onChange={(e) =>
                          setAdvancePayment(
                            e.target.value ? Number(e.target.value) : "",
                          )
                        }
                        className="w-full px-3 py-2 border border-blue-200 bg-white rounded-lg text-sm focus:ring-2 focus:ring-blue-500 text-left"
                        dir="ltr"
                      />
                    </div>
                    <div className="col-span-2">
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="w-full px-2 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500"
                      >
                        {paymentMethodsList.map((method) => (
                          <option key={method.id} value={method.id}>
                            {method.label}
                          </option>
                        ))}
                        <option value="other">
                          {language === "fr" ? "Autre" : "أخرى"}
                        </option>
                      </select>
                    </div>
                  </div>
                  {Number(sellingPrice) > 0 && Number(advancePayment) > 0 && (
                    <div className="mt-2 text-xs font-semibold flex justify-between bg-white px-2 py-1.5 border border-slate-100 rounded">
                      <span className="text-slate-500">
                        {language === "fr"
                          ? "Reste dû par le client :"
                          : "المتبقي على العميل:"}
                      </span>
                      <span className="text-red-500">
                        {Number(sellingPrice) - Number(advancePayment)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>

        <div className="p-4 sm:p-5 border-t border-slate-200 bg-white flex justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 text-slate-600 font-semibold hover:bg-slate-100 rounded-xl transition-colors"
          >
            {language === "fr" ? "Annuler" : "إلغاء"}
          </button>
          <button
            type="submit"
            form="visa-form"
            disabled={(!customerId && !isManualEntry) || isSubmitting}
            className="px-8 py-2.5 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {isSubmitting ? (
              <>
                <RefreshCw className="w-5 h-5 animate-spin" />{" "}
                {language === "fr" ? "Enregistrement..." : "جاري الحفظ..."}
              </>
            ) : language === "fr" ? (
              "Enregistrer et émettre"
            ) : (
              "حفظ وإصدار"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
