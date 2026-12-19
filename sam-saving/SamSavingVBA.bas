Attribute VB_Name = "SamSavingVBA"
Option Explicit

' ============================================================
' SamSavingVBA - Integrated VBA replacement for Power Query
'   Import into: SAM Saving Template.xlsm
'                (Alt+F11 -> File -> Import File -> SamSavingVBA.bas)
'
'   Workflow for IE:
'     1. Run Step1_GetPlan            -> pulls V_PlanDaily (CAPS_CMVN) into sheet "Plan"
'     2. Run Step2_CheckDB_NewStyles  -> checks every Plan style in DB3 -> DB1 -> DB2:
'          - DB3 (MK026, ETSDB_CAVLM)         = Already done saving
'          - DB1 (MK023, CrystalMartinReport) = NOT YET done saving -> sent to "New Styles" & "New Style Ops"
'          - DB2 (Costing, STMS_Info)         = NOT YET done saving -> sent to "New Styles" & "New Style Ops"
'          - Not found in DB3/DB1/DB2         = sent to "Missing Styles"
'     Or run RunAll_PlanAndNewStyles to execute Step 1 + Step 2 in one click!
'
'   Notes:
'     - Keeps your existing GetDataConso2 macro & "Data Conso" sheet untouched
'       so "Data Conso" remains the central Core Library source (Version A vs MK026).
'     - Set PLAN_UID / PLAN_PWD below if 192.168.46.243 uses SQL login instead of
'       Windows Authentication (Trusted_Connection=Yes).
' ============================================================

Private Const PLAN_SERVER As String = "192.168.46.243"
Private Const PLAN_DB     As String = "CAPS_CMVN"
Private Const PLAN_UID    As String = ""          ' Leave blank for Windows Auth, or enter SQL user
Private Const PLAN_PWD    As String = ""          ' Leave blank for Windows Auth, or enter SQL password
Private Const DAYS_BACK   As Long = 5
Private Const MONTHS_AHEAD As Long = 4

Private Const MAIN_SERVER As String = "192.168.48.34"
Private Const MAIN_UID    As String = "etsrp"
Private Const MAIN_PWD    As String = "123456"
Private Const DB3_NAME    As String = "ETSDB_CAVLM"          ' MK026 (Already saved)
Private Const DB1_NAME    As String = "CrystalMartinReport"  ' MK023 / Version A (Not yet saved)

' ============================================================
' One-click runner: Step 1 + Step 2
' ============================================================
Sub RunAll_PlanAndNewStyles()
    If Step1_GetPlan_Core() Then
        Step2_CheckDB_NewStyles
    End If
End Sub

' ============================================================
' Step 1: Pull Plan & Qty from CAPS_CMVN (replaces 1_PlanDaily.pq)
' ============================================================
Sub Step1_GetPlan()
    Step1_GetPlan_Core
End Sub

Private Function Step1_GetPlan_Core() As Boolean
    Dim conn As Object, rs As Object
    Dim ws As Worksheet
    Dim sql As String
    Dim rowsArr As Variant, outArr() As Variant
    Dim rCount As Long, i As Long

    On Error GoTo Fail
    Application.ScreenUpdating = False
    Application.StatusBar = "Step 1: Connecting to CAPS_CMVN (" & PLAN_SERVER & ")..."

    Set conn = OpenPlanConn()

    sql = _
    "SELECT Unit, Line, cust_name_short, Plan_Date, Style_Code, SUM(Plan_Qty) AS Plan_Qty " & _
    "FROM V_PlanDaily " & _
    "WHERE Plan_date >= DATEADD(DAY, -" & DAYS_BACK & ", CAST(GETDATE() AS DATE)) " & _
    "  AND Plan_date <  DATEADD(MONTH, " & MONTHS_AHEAD & ", CAST(GETDATE() AS DATE)) " & _
    "  AND Style_Code IS NOT NULL " & _
    "  AND LTRIM(RTRIM(Style_Code)) <> '' " & _
    "GROUP BY Unit, cust_name_short, Line, Style_Code, Plan_Date " & _
    "ORDER BY Unit, Line, Plan_Date"

    Application.StatusBar = "Step 1: Querying V_PlanDaily..."
    Set rs = conn.Execute(sql)

    Set ws = GetOrCreateWs("Plan")
    ws.Cells.Clear
    ws.Range("A1:F1").Value = Array("Unit", "Line", "cust_name_short", "Plan_Date", "Style_Code", "Plan_Qty")
    ws.Rows(1).Font.Bold = True

    If Not rs.EOF Then
        rowsArr = rs.GetRows()
        rCount = UBound(rowsArr, 2) + 1
        ReDim outArr(1 To rCount, 1 To 6)
        For i = 0 To rCount - 1
            outArr(i + 1, 1) = NzStrSS(rowsArr(0, i))
            outArr(i + 1, 2) = NzStrSS(rowsArr(1, i))
            outArr(i + 1, 3) = NzStrSS(rowsArr(2, i))
            outArr(i + 1, 4) = rowsArr(3, i)
            outArr(i + 1, 5) = Trim(NzStrSS(rowsArr(4, i)))
            outArr(i + 1, 6) = rowsArr(5, i)
        Next i
        ws.Range(ws.Cells(2, 1), ws.Cells(rCount + 1, 6)).Value = outArr
        ws.Range(ws.Cells(2, 4), ws.Cells(rCount + 1, 4)).NumberFormat = "dd/mm/yyyy"
    End If

    rs.Close
    conn.Close
    ws.Columns.AutoFit

    Application.StatusBar = False
    Application.ScreenUpdating = True
    MsgBox "Step 1 Complete! Loaded " & rCount & " plan row(s) into sheet 'Plan'.", vbInformation
    Step1_GetPlan_Core = True
    Exit Function

Fail:
    Application.StatusBar = False
    Application.ScreenUpdating = True
    On Error Resume Next
    If Not rs Is Nothing Then If rs.State = 1 Then rs.Close
    If Not conn Is Nothing Then If conn.State = 1 Then conn.Close
    MsgBox "Step 1 (GetPlan) failed: " & Err.Description & vbCrLf & _
           "Check PLAN_UID / PLAN_PWD at the top of SamSavingVBA if SQL login is required.", vbCritical
    Step1_GetPlan_Core = False
End Function

' ============================================================
' Step 2: Check Plan styles against DB3 -> DB1 -> DB2
'   - DB3 (MK026) = Already done saving
'   - DB1 (MK023) & DB2 (Costing) = Need saving -> "New Styles" & "New Style Ops"
'   - None = "Missing Styles"
' ============================================================
Sub Step2_CheckDB_NewStyles()
    Dim planWs As Worksheet, newWs As Worksheet, opsWs As Worksheet, missWs As Worksheet, statWs As Worksheet
    Dim lastRow As Long, r As Long, i As Long
    Dim styleMeta As Object   ' UCase(style) -> Array(origStyle, firstDate, linesCsv, totalQty)
    Dim foundDB3 As Object, foundDB1 As Object, foundDB2 As Object, inConso As Object
    Dim allStyles() As String, remDB1() As String, remDB2() As String, missDB3() As String
    Dim nAll As Long, nRem1 As Long, nRem2 As Long, nMissDB3 As Long, nBackfillRows As Long
    Dim sk As String, st As String, ln As String, dtVal As Variant, qtyVal As Double
    Dim meta As Variant
    Dim opsColl As Collection
    Dim conn3 As Object, conn1 As Object
    Dim outNew() As Variant, outOps() As Variant, outStat() As Variant
    Dim nNew As Long, nOps As Long, nMiss As Long, mRow As Long
    Dim rec As Variant, key As Variant
    Dim consoWs As Worksheet, cLast As Long, cArr As Variant

    On Error GoTo Fail
    Application.ScreenUpdating = False

    Set planWs = GetOrCreateWs("Plan")
    lastRow = planWs.Cells(planWs.Rows.Count, 5).End(xlUp).Row
    If lastRow < 2 Then
        MsgBox "Sheet 'Plan' is empty. Please run Step1_GetPlan first.", vbExclamation
        GoTo CleanExit
    End If

    ' ---- 1. Collect unique styles from Plan ----
    Set styleMeta = CreateObject("Scripting.Dictionary")
    For r = 2 To lastRow
        st = Trim(NzStrSS(planWs.Cells(r, 5).Value))
        If st <> "" Then
            sk = UCase(st)
            ln = Trim(NzStrSS(planWs.Cells(r, 2).Value))
            dtVal = planWs.Cells(r, 4).Value
            qtyVal = Val(NzStrSS(planWs.Cells(r, 6).Value))
            If Not styleMeta.Exists(sk) Then
                styleMeta.Add sk, Array(st, dtVal, ln, qtyVal)
            Else
                meta = styleMeta(sk)
                If IsDate(dtVal) And (Not IsDate(meta(1)) Or CDate(dtVal) < CDate(meta(1))) Then meta(1) = dtVal
                If ln <> "" And InStr(1, "," & meta(2) & ",", "," & ln & ",", vbTextCompare) = 0 Then
                    meta(2) = IIf(meta(2) = "", ln, meta(2) & "," & ln)
                End If
                meta(3) = CDbl(meta(3)) + qtyVal
                styleMeta(sk) = meta
            End If
        End If
    Next r

    nAll = styleMeta.Count
    ReDim allStyles(1 To nAll)
    i = 0
    For Each key In styleMeta.Keys
        i = i + 1
        allStyles(i) = styleMeta(key)(0)
    Next key

    Set foundDB3 = CreateObject("Scripting.Dictionary")
    Set foundDB1 = CreateObject("Scripting.Dictionary")
    Set foundDB2 = CreateObject("Scripting.Dictionary")
    Set opsColl = New Collection

    ' ---- 2. Check DB3 (MK026 = ETSDB_CAVLM) ----
    Application.StatusBar = "Step 2: Checking DB3 (MK026) for " & nAll & " styles..."
    Set conn3 = OpenMainConn(DB3_NAME)
    CheckDB3 conn3, allStyles, nAll, foundDB3
    conn3.Close

    ' ---- 2b. Backfill any DB3 (MK026) Plan styles not yet in Data Conso (with MK023 Ver A + MK026 + EffDate) ----
    Set inConso = CreateObject("Scripting.Dictionary")
    Set consoWs = GetOrCreateWs("Data Conso")
    cLast = consoWs.Cells(consoWs.Rows.Count, 1).End(xlUp).Row
    If cLast >= 3 Then
        cArr = consoWs.Range(consoWs.Cells(3, 1), consoWs.Cells(cLast, 9)).Value
        For r = 1 To UBound(cArr, 1)
            sk = UCase(Trim(NzStrSS(cArr(r, 1))))
            If sk <> "" And Trim(NzStrSS(cArr(r, 9))) <> "" Then inConso(sk) = True
        Next r
    End If

    nMissDB3 = 0
    For i = 1 To nAll
        sk = UCase(allStyles(i))
        If foundDB3.Exists(sk) And Not inConso.Exists(sk) Then
            nMissDB3 = nMissDB3 + 1
            ReDim Preserve missDB3(1 To nMissDB3)
            missDB3(nMissDB3) = allStyles(i)
        End If
    Next i

    nBackfillRows = 0
    If nMissDB3 > 0 Then
        Application.StatusBar = "Step 2: Pulling MK023 (Ver A) + MK026 for " & nMissDB3 & " DB3 styles into Data Conso..."
        nBackfillRows = BackfillDB3IntoDataConso(missDB3, nMissDB3)
    End If

    ' ---- 3. Styles NOT in DB3 -> Check DB1 (MK023 = CrystalMartinReport) ----
    nRem1 = 0
    For i = 1 To nAll
        If Not foundDB3.Exists(UCase(allStyles(i))) Then
            nRem1 = nRem1 + 1
            ReDim Preserve remDB1(1 To nRem1)
            remDB1(nRem1) = allStyles(i)
        End If
    Next i

    Set conn1 = OpenMainConn(DB1_NAME)
    If nRem1 > 0 Then
        Application.StatusBar = "Step 2: Checking DB1 (MK023) for " & nRem1 & " styles..."
        QueryDB1 conn1, remDB1, nRem1, foundDB1, opsColl
    End If

    ' ---- 4. Styles NOT in DB3 and NOT in DB1 -> Check DB2 (Costing = STMS_Info) ----
    nRem2 = 0
    For i = 1 To nRem1
        If Not foundDB1.Exists(UCase(remDB1(i))) Then
            nRem2 = nRem2 + 1
            ReDim Preserve remDB2(1 To nRem2)
            remDB2(nRem2) = remDB1(i)
        End If
    Next i

    If nRem2 > 0 Then
        Application.StatusBar = "Step 2: Checking DB2 (Costing) for " & nRem2 & " styles..."
        QueryDB2 conn1, remDB2, nRem2, foundDB2, opsColl
    End If
    conn1.Close

    ' ---- 5. Write "New Styles" (ONLY DB1 + DB2 styles needing saving) ----
    Set newWs = GetOrCreateWs("New Styles")
    newWs.Cells.Clear
    newWs.Range("A1:F1").Value = Array("StyleNo", "DataSource", "OpCount", "PlanFirstDate", "Lines", "TotalPlanQty")
    newWs.Rows(1).Font.Bold = True

    nNew = foundDB1.Count + foundDB2.Count
    If nNew > 0 Then
        ReDim outNew(1 To nNew, 1 To 6)
        r = 0
        For Each key In styleMeta.Keys
            If foundDB1.Exists(key) Or foundDB2.Exists(key) Then
                r = r + 1
                meta = styleMeta(key)
                outNew(r, 1) = meta(0)
                outNew(r, 2) = IIf(foundDB1.Exists(key), "DB1 (MK023)", "DB2 (Costing)")
                outNew(r, 3) = IIf(foundDB1.Exists(key), foundDB1(key), foundDB2(key))
                outNew(r, 4) = meta(1)
                outNew(r, 5) = meta(2)
                outNew(r, 6) = meta(3)
            End If
        Next key
        newWs.Range(newWs.Cells(2, 1), newWs.Cells(nNew + 1, 6)).Value = outNew
        newWs.Range(newWs.Cells(2, 4), newWs.Cells(nNew + 1, 4)).NumberFormat = "dd/mm/yyyy"
    End If
    newWs.Columns.AutoFit

    ' ---- 6. Write "New Style Ops" (operations of DB1 + DB2 styles for the web tool) ----
    Set opsWs = GetOrCreateWs("New Style Ops")
    opsWs.Cells.Clear
    opsWs.Range("A1:I1").Value = Array("StyleNo", "OperationNo", "GxCode", "Opn Name", "Machine", "Type", "Department", "BaseSAM", "DataSource")
    opsWs.Rows(1).Font.Bold = True

    nOps = opsColl.Count
    If nOps > 0 Then
        ReDim outOps(1 To nOps, 1 To 9)
        For i = 1 To nOps
            rec = opsColl(i)
            outOps(i, 1) = rec(0)
            outOps(i, 2) = OpNoValSS(rec(1))
            outOps(i, 3) = rec(2)
            outOps(i, 4) = rec(3)
            outOps(i, 5) = rec(4)
            outOps(i, 6) = rec(5)
            outOps(i, 7) = rec(6)
            outOps(i, 8) = rec(7)
            outOps(i, 9) = rec(8)
        Next i
        opsWs.Range(opsWs.Cells(2, 1), opsWs.Cells(nOps + 1, 9)).Value = outOps
    End If
    opsWs.Columns.AutoFit

    ' ---- 7. Write "Missing Styles" (not in DB3, DB1, or DB2) ----
    Set missWs = GetOrCreateWs("Missing Styles")
    missWs.Cells.Clear
    missWs.Range("A1:B1").Value = Array("StyleNo", "Status")
    missWs.Rows(1).Font.Bold = True
    mRow = 2
    nMiss = 0
    For i = 1 To nRem2
        If Not foundDB2.Exists(UCase(remDB2(i))) Then
            missWs.Cells(mRow, 1).Value = remDB2(i)
            missWs.Cells(mRow, 2).Value = "Not found in DB3, DB1, or DB2"
            mRow = mRow + 1
            nMiss = nMiss + 1
        End If
    Next i
    If nMiss = 0 Then missWs.Cells(2, 1).Value = "All plan styles found"
    missWs.Columns.AutoFit

    ' ---- 8. Write "Plan Status" summary ----
    Set statWs = GetOrCreateWs("Plan Status")
    statWs.Cells.Clear
    statWs.Range("A1:E1").Value = Array("StyleNo", "Source", "SavingStatus", "PlanFirstDate", "Lines")
    statWs.Rows(1).Font.Bold = True
    ReDim outStat(1 To nAll, 1 To 5)
    r = 0
    For Each key In styleMeta.Keys
        r = r + 1
        meta = styleMeta(key)
        outStat(r, 1) = meta(0)
        If foundDB3.Exists(key) Then
            outStat(r, 2) = "DB3 (MK026)"
            outStat(r, 3) = "Already Done"
        ElseIf foundDB1.Exists(key) Then
            outStat(r, 2) = "DB1 (MK023)"
            outStat(r, 3) = "Need Saving"
        ElseIf foundDB2.Exists(key) Then
            outStat(r, 2) = "DB2 (Costing)"
            outStat(r, 3) = "Need Saving"
        Else
            outStat(r, 2) = "None"
            outStat(r, 3) = "Missing"
        End If
        outStat(r, 4) = meta(1)
        outStat(r, 5) = meta(2)
    Next key
    statWs.Range(statWs.Cells(2, 1), statWs.Cells(nAll + 1, 5)).Value = outStat
    statWs.Range(statWs.Cells(2, 4), statWs.Cells(nAll + 1, 4)).NumberFormat = "dd/mm/yyyy"
    statWs.Columns.AutoFit

    MsgBox "Step 2 Complete!" & vbCrLf & _
           "- Plan styles checked: " & nAll & vbCrLf & _
           "- DB3 (MK026 - Already done): " & foundDB3.Count & _
           IIf(nMissDB3 > 0, " (backfilled " & nMissDB3 & " style(s) / " & nBackfillRows & " rows into Data Conso)", " (all already in Data Conso)") & vbCrLf & _
           "- DB1 (MK023 - Need saving): " & foundDB1.Count & vbCrLf & _
           "- DB2 (Costing - Need saving): " & foundDB2.Count & vbCrLf & _
           "- Missing: " & nMiss & vbCrLf & vbCrLf & _
           "Sent " & nNew & " style(s) (" & nOps & " ops) to 'New Styles' & 'New Style Ops'." & vbCrLf & _
           "Save this file and click Refresh in the SAM Saving web tool.", vbInformation

CleanExit:
    Application.StatusBar = False
    Application.ScreenUpdating = True
    Exit Sub

Fail:
    Application.StatusBar = False
    Application.ScreenUpdating = True
    On Error Resume Next
    If Not conn3 Is Nothing Then If conn3.State = 1 Then conn3.Close
    If Not conn1 Is Nothing Then If conn1.State = 1 Then conn1.Close
    MsgBox "Step 2 failed: " & Err.Description, vbCritical
End Sub

' ============================================================
' Helper: Ensure Data Conso sheet has standard 2-row header
' ============================================================
Private Sub EnsureDataConsoHeaders(ByVal consoWs As Worksheet)
    If Trim(NzStrSS(consoWs.Cells(2, 1).Value)) = "" Then
        consoWs.Range("H1").Value = "Version A"
        consoWs.Range("I1").Value = "MK026"
        With consoWs.Range("H1:I1")
            .Font.Bold = True
            .Interior.Color = RGB(221, 235, 247)
            .HorizontalAlignment = xlCenter
        End With
        consoWs.Range("A2:J2").Value = Array("StyleNo", "OperationNo", "GxCode", "Opn Name", "Machine", "Type", "Department", "BaseSAM", "BaseSAM", "MK026 Eff date")
        consoWs.Range("A2:J2").Font.Bold = True
    End If
End Sub

' ============================================================
' Helper: Pull MK026 (ETSDB_CAVLM) + Version A (CrystalMartinReport)
'   for a list of DB3 styles and merge/replace into "Data Conso"
' ============================================================
Private Function BackfillDB3IntoDataConso(styles() As String, ByVal nStyles As Long) As Long
    Dim conn3 As Object, conn1 As Object, rs As Object
    Dim dict As Object, targetSet As Object
    Dim i As Long, j As Long, r As Long, n As Long
    Dim inList As String, sql As String
    Dim st As String, sk As String, opNo As String, gxCode As String, gxName As String
    Dim mach As String, gxType As String, k As String, base As String
    Dim rec As Variant, newRec(0 To 9) As Variant
    Dim consoWs As Worksheet, lastRow As Long, keepCount As Long, newCount As Long, totalOut As Long
    Dim oldArr As Variant, outArr() As Variant, keys As Variant

    Set dict = CreateObject("Scripting.Dictionary")
    Set targetSet = CreateObject("Scripting.Dictionary")
    For i = 1 To nStyles
        targetSet(UCase(Trim(styles(i)))) = True
    Next i

    ' 1. Pull MK026 SAM + EffDate from ETSDB_CAVLM
    Set conn3 = OpenMainConn(DB3_NAME)
    For i = 1 To nStyles Step 80
        j = IIf(i + 79 <= nStyles, i + 79, nStyles)
        inList = BuildInList(styles, i, j)
        sql = _
        "SELECT t.StyleNo, t.EffDate, e1.GxNO, e1.GxCode, e1.SamValue, e1.VieKind, e1.GxType " & _
        "FROM tbSczzdGxDetail e1 " & _
        "INNER JOIN ( " & _
        "  SELECT StyleNo, EffDate, sid FROM ( " & _
        "    SELECT e.StyleNo, e.EffDate, e.sid, " & _
        "           ROW_NUMBER() OVER (PARTITION BY e.StyleNo ORDER BY e.EffDate DESC, e.sid DESC) AS rs " & _
        "    FROM tbSczzdGxMain e WHERE e.StyleNo IN (" & inList & ") " & _
        "  ) x WHERE x.rs = 1 " & _
        ") t ON e1.cnid = t.sid " & _
        "ORDER BY t.StyleNo, e1.GxNO"
        Set rs = conn3.Execute(sql)
        Do While Not rs.EOF
            st = Trim(NzStrSS(rs.Fields("StyleNo").Value))
            opNo = NzStrSS(rs.Fields("GxNO").Value)
            gxCode = NzStrSS(rs.Fields("GxCode").Value)
            If st <> "" And Not IsExcludedOpSS(opNo, gxCode) Then
                sk = UCase(st)
                gxCode = CleanGxCodeSS(gxCode)
                mach = Trim(NzStrSS(rs.Fields("VieKind").Value))
                gxType = Trim(NzStrSS(rs.Fields("GxType").Value))
                base = sk & "|" & Trim(opNo) & "|" & gxCode
                k = base: n = 1
                Do While dict.Exists(k)
                    rec = dict(k)
                    If IsEmpty(rec(8)) Or rec(8) = "" Then Exit Do
                    n = n + 1: k = base & "#" & n
                Loop
                If Not dict.Exists(k) Then
                    newRec(0) = st: newRec(1) = OpNoValSS(opNo): newRec(2) = gxCode: newRec(3) = ""
                    newRec(4) = mach: newRec(5) = gxType: newRec(6) = GetDeptSS(gxType)
                    newRec(7) = "": newRec(8) = "": newRec(9) = ""
                    dict.Add k, newRec
                End If
                rec = dict(k)
                If Not IsNull(rs.Fields("SamValue").Value) Then rec(8) = rs.Fields("SamValue").Value
                If Not IsNull(rs.Fields("EffDate").Value) Then rec(9) = rs.Fields("EffDate").Value
                dict(k) = rec
            End If
            rs.MoveNext
        Loop
        rs.Close
        DoEvents
    Next i
    conn3.Close

    ' 2. Pull matching Version A (MK023) SAM from CrystalMartinReport
    Set conn1 = OpenMainConn(DB1_NAME)
    For i = 1 To nStyles Step 80
        j = IIf(i + 79 <= nStyles, i + 79, nStyles)
        inList = BuildInList(styles, i, j)
        sql = _
        "SELECT t.StyleNo, d.GxNO, d.GxCode, d.GxName, d.VieKind, d.GxType, d.SamValue " & _
        "FROM tb_stylegxDetail d " & _
        "INNER JOIN ( " & _
        "  SELECT sid, StyleNo FROM ( " & _
        "    SELECT sid, StyleNo, Version, EffDate, " & _
        "           ROW_NUMBER() OVER (PARTITION BY StyleNo, Version ORDER BY EffDate DESC, sid DESC) rn " & _
        "    FROM tb_stylegxMain WHERE StyleNo IN (" & inList & ") AND Version = 'A' " & _
        "  ) x WHERE rn = 1 " & _
        ") t ON d.cnid = t.sid " & _
        "ORDER BY t.StyleNo, d.GxNO"
        Set rs = conn1.Execute(sql)
        Do While Not rs.EOF
            st = Trim(NzStrSS(rs.Fields("StyleNo").Value))
            opNo = NzStrSS(rs.Fields("GxNO").Value)
            gxCode = NzStrSS(rs.Fields("GxCode").Value)
            If st <> "" And Not IsExcludedOpSS(opNo, gxCode) Then
                sk = UCase(st)
                gxCode = CleanGxCodeSS(gxCode)
                gxName = CleanOpNameSS(NzStrSS(rs.Fields("GxName").Value))
                mach = Trim(NzStrSS(rs.Fields("VieKind").Value))
                gxType = Trim(NzStrSS(rs.Fields("GxType").Value))
                base = sk & "|" & Trim(opNo) & "|" & gxCode
                k = base: n = 1
                Do While dict.Exists(k)
                    rec = dict(k)
                    If IsEmpty(rec(7)) Or rec(7) = "" Then Exit Do
                    n = n + 1: k = base & "#" & n
                Loop
                If Not dict.Exists(k) Then
                    newRec(0) = st: newRec(1) = OpNoValSS(opNo): newRec(2) = gxCode: newRec(3) = gxName
                    newRec(4) = mach: newRec(5) = gxType: newRec(6) = GetDeptSS(gxType)
                    newRec(7) = "": newRec(8) = "": newRec(9) = ""
                    dict.Add k, newRec
                End If
                rec = dict(k)
                If rec(3) = "" Then rec(3) = gxName
                If rec(4) = "" Then rec(4) = mach
                If rec(5) = "" Then rec(5) = gxType
                If rec(6) = "" Then rec(6) = GetDeptSS(gxType)
                If Not IsNull(rs.Fields("SamValue").Value) Then rec(7) = rs.Fields("SamValue").Value
                dict(k) = rec
            End If
            rs.MoveNext
        Loop
        rs.Close
        DoEvents
    Next i
    conn1.Close

    ' 3. Merge into Data Conso (replacing any partial rows for those styles)
    Set consoWs = GetOrCreateWs("Data Conso")
    EnsureDataConsoHeaders consoWs
    lastRow = consoWs.Cells(consoWs.Rows.Count, 1).End(xlUp).Row
    keepCount = 0
    If lastRow >= 3 Then
        oldArr = consoWs.Range(consoWs.Cells(3, 1), consoWs.Cells(lastRow, 10)).Value
        For r = 1 To UBound(oldArr, 1)
            sk = UCase(Trim(NzStrSS(oldArr(r, 1))))
            If sk <> "" And Not targetSet.Exists(sk) Then keepCount = keepCount + 1
        Next r
    End If

    newCount = dict.Count
    totalOut = keepCount + newCount
    If totalOut > 0 Then
        ReDim outArr(1 To totalOut, 1 To 10)
        i = 0
        If lastRow >= 3 Then
            For r = 1 To UBound(oldArr, 1)
                sk = UCase(Trim(NzStrSS(oldArr(r, 1))))
                If sk <> "" And Not targetSet.Exists(sk) Then
                    i = i + 1
                    For j = 1 To 10: outArr(i, j) = oldArr(r, j): Next j
                End If
            Next r
        End If
        keys = dict.Keys
        For r = 0 To newCount - 1
            rec = dict(keys(r))
            i = i + 1
            For j = 1 To 10: outArr(i, j) = rec(j - 1): Next j
        Next r
        If lastRow >= 3 Then consoWs.Range(consoWs.Cells(3, 1), consoWs.Cells(lastRow, 10)).ClearContents
        consoWs.Range(consoWs.Cells(3, 1), consoWs.Cells(totalOut + 2, 10)).Value = outArr
        consoWs.Range(consoWs.Cells(3, 10), consoWs.Cells(totalOut + 2, 10)).NumberFormat = "dd/mm/yyyy"
    End If

    BackfillDB3IntoDataConso = newCount
End Function

' ============================================================
' Step 3 (Daily Fast Sync): RefreshMK026_Recent
'   Queries ETSDB_CAVLM (MK026) ONLY for styles whose EffDate
'   changed in the last N days (default 14), fetches their
'   matching Version A from CrystalMartinReport, and updates
'   only those styles in "Data Conso" (~2-5 seconds).
' ============================================================
Sub RefreshMK026_Recent()
    Dim daysStr As String, lookbackDays As Long
    Dim conn3 As Object, conn1 As Object, rs As Object
    Dim sql As String
    Dim changedStyles As Object, dict As Object
    Dim st As String, sk As String, opNo As String, gxCode As String, gxName As String
    Dim mach As String, gxType As String, k As String, base As String
    Dim rec As Variant, newRec(0 To 9) As Variant
    Dim consoWs As Worksheet
    Dim lastRow As Long, r As Long, keepCount As Long, newCount As Long, totalOut As Long
    Dim oldArr As Variant, outArr() As Variant
    Dim styleArr() As String, nStyles As Long, i As Long, j As Long, n As Long
    Dim inList As String, keys As Variant, key As Variant

    On Error GoTo Fail

    daysStr = InputBox("Refresh MK026 styles modified in the last how many days?", "RefreshMK026_Recent", "14")
    If Trim(daysStr) = "" Then Exit Sub
    lookbackDays = CLng(Val(daysStr))
    If lookbackDays <= 0 Then lookbackDays = 14

    Application.ScreenUpdating = False
    Application.StatusBar = "Querying MK026 styles updated in last " & lookbackDays & " days..."

    Set changedStyles = CreateObject("Scripting.Dictionary")
    Set dict = CreateObject("Scripting.Dictionary")

    ' ---- 1. Pull recently modified MK026 rows from ETSDB_CAVLM ----
    Set conn3 = OpenMainConn(DB3_NAME)
    sql = _
    "SELECT t.StyleNo, t.EffDate, e1.GxNO, e1.GxCode, e1.SamValue, e1.VieKind, e1.GxType " & _
    "FROM tbSczzdGxDetail e1 " & _
    "INNER JOIN ( " & _
    "  SELECT StyleNo, EffDate, sid FROM ( " & _
    "    SELECT e.StyleNo, e.EffDate, e.sid, " & _
    "           ROW_NUMBER() OVER (PARTITION BY e.StyleNo ORDER BY e.EffDate DESC, e.sid DESC) AS rs " & _
    "    FROM tbSczzdGxMain e " & _
    "  ) x WHERE x.rs = 1 AND x.EffDate >= DATEADD(DAY, -" & lookbackDays & ", CAST(GETDATE() AS DATE)) " & _
    ") t ON e1.cnid = t.sid " & _
    "ORDER BY t.StyleNo, e1.GxNO"

    Set rs = conn3.Execute(sql)
    Do While Not rs.EOF
        st = Trim(NzStrSS(rs.Fields("StyleNo").Value))
        opNo = NzStrSS(rs.Fields("GxNO").Value)
        gxCode = NzStrSS(rs.Fields("GxCode").Value)
        If st <> "" And Not IsExcludedOpSS(opNo, gxCode) Then
            sk = UCase(st)
            If Not changedStyles.Exists(sk) Then changedStyles.Add sk, st
            gxCode = CleanGxCodeSS(gxCode)
            mach = Trim(NzStrSS(rs.Fields("VieKind").Value))
            gxType = Trim(NzStrSS(rs.Fields("GxType").Value))

            base = sk & "|" & Trim(opNo) & "|" & gxCode
            k = base: n = 1
            Do While dict.Exists(k)
                rec = dict(k)
                If IsEmpty(rec(8)) Or rec(8) = "" Then Exit Do
                n = n + 1: k = base & "#" & n
            Loop
            If Not dict.Exists(k) Then
                newRec(0) = st: newRec(1) = OpNoValSS(opNo): newRec(2) = gxCode: newRec(3) = ""
                newRec(4) = mach: newRec(5) = gxType: newRec(6) = GetDeptSS(gxType)
                newRec(7) = "": newRec(8) = "": newRec(9) = ""
                dict.Add k, newRec
            End If
            rec = dict(k)
            If Not IsNull(rs.Fields("SamValue").Value) Then rec(8) = rs.Fields("SamValue").Value
            If Not IsNull(rs.Fields("EffDate").Value) Then rec(9) = rs.Fields("EffDate").Value
            dict(k) = rec
        End If
        rs.MoveNext
    Loop
    rs.Close
    conn3.Close

    nStyles = changedStyles.Count
    If nStyles = 0 Then
        Application.StatusBar = False
        Application.ScreenUpdating = True
        MsgBox "No MK026 styles changed in the last " & lookbackDays & " days.", vbInformation
        Exit Sub
    End If

    ' ---- 2. Pull matching Version A rows from CrystalMartinReport ----
    Application.StatusBar = "Fetching Version A for " & nStyles & " updated MK026 styles..."
    ReDim styleArr(1 To nStyles)
    i = 0
    For Each key In changedStyles.Keys
        i = i + 1
        styleArr(i) = changedStyles(key)
    Next key

    Set conn1 = OpenMainConn(DB1_NAME)
    For i = 1 To nStyles Step 80
        j = IIf(i + 79 <= nStyles, i + 79, nStyles)
        inList = BuildInList(styleArr, i, j)
        sql = _
        "SELECT t.StyleNo, d.GxNO, d.GxCode, d.GxName, d.VieKind, d.GxType, d.SamValue " & _
        "FROM tb_stylegxDetail d " & _
        "INNER JOIN ( " & _
        "  SELECT sid, StyleNo FROM ( " & _
        "    SELECT sid, StyleNo, Version, EffDate, " & _
        "           ROW_NUMBER() OVER (PARTITION BY StyleNo, Version ORDER BY EffDate DESC, sid DESC) rn " & _
        "    FROM tb_stylegxMain WHERE StyleNo IN (" & inList & ") AND Version = 'A' " & _
        "  ) x WHERE rn = 1 " & _
        ") t ON d.cnid = t.sid " & _
        "ORDER BY t.StyleNo, d.GxNO"
        Set rs = conn1.Execute(sql)
        Do While Not rs.EOF
            st = Trim(NzStrSS(rs.Fields("StyleNo").Value))
            opNo = NzStrSS(rs.Fields("GxNO").Value)
            gxCode = NzStrSS(rs.Fields("GxCode").Value)
            If st <> "" And Not IsExcludedOpSS(opNo, gxCode) Then
                sk = UCase(st)
                gxCode = CleanGxCodeSS(gxCode)
                gxName = CleanOpNameSS(NzStrSS(rs.Fields("GxName").Value))
                mach = Trim(NzStrSS(rs.Fields("VieKind").Value))
                gxType = Trim(NzStrSS(rs.Fields("GxType").Value))

                base = sk & "|" & Trim(opNo) & "|" & gxCode
                k = base: n = 1
                Do While dict.Exists(k)
                    rec = dict(k)
                    If IsEmpty(rec(7)) Or rec(7) = "" Then Exit Do
                    n = n + 1: k = base & "#" & n
                Loop
                If Not dict.Exists(k) Then
                    newRec(0) = st: newRec(1) = OpNoValSS(opNo): newRec(2) = gxCode: newRec(3) = gxName
                    newRec(4) = mach: newRec(5) = gxType: newRec(6) = GetDeptSS(gxType)
                    newRec(7) = "": newRec(8) = "": newRec(9) = ""
                    dict.Add k, newRec
                End If
                rec = dict(k)
                If rec(3) = "" Then rec(3) = gxName
                If rec(4) = "" Then rec(4) = mach
                If rec(5) = "" Then rec(5) = gxType
                If rec(6) = "" Then rec(6) = GetDeptSS(gxType)
                If Not IsNull(rs.Fields("SamValue").Value) Then rec(7) = rs.Fields("SamValue").Value
                dict(k) = rec
            End If
            rs.MoveNext
        Loop
        rs.Close
        DoEvents
    Next i
    conn1.Close

    ' ---- 3. Replace only those styles in "Data Conso" ----
    Application.StatusBar = "Updating Data Conso..."
    Set consoWs = GetOrCreateWs("Data Conso")
    EnsureDataConsoHeaders consoWs
    lastRow = consoWs.Cells(consoWs.Rows.Count, 1).End(xlUp).Row
    keepCount = 0
    If lastRow >= 3 Then
        oldArr = consoWs.Range(consoWs.Cells(3, 1), consoWs.Cells(lastRow, 10)).Value
        For r = 1 To UBound(oldArr, 1)
            sk = UCase(Trim(NzStrSS(oldArr(r, 1))))
            If sk <> "" And Not changedStyles.Exists(sk) Then keepCount = keepCount + 1
        Next r
    End If

    newCount = dict.Count
    totalOut = keepCount + newCount
    ReDim outArr(1 To totalOut, 1 To 10)

    i = 0
    If lastRow >= 3 Then
        For r = 1 To UBound(oldArr, 1)
            sk = UCase(Trim(NzStrSS(oldArr(r, 1))))
            If sk <> "" And Not changedStyles.Exists(sk) Then
                i = i + 1
                For j = 1 To 10: outArr(i, j) = oldArr(r, j): Next j
            End If
        Next r
    End If

    keys = dict.Keys
    For r = 0 To newCount - 1
        rec = dict(keys(r))
        i = i + 1
        For j = 1 To 10: outArr(i, j) = rec(j - 1): Next j
    Next r

    If lastRow >= 3 Then consoWs.Range(consoWs.Cells(3, 1), consoWs.Cells(lastRow, 10)).ClearContents
    If totalOut > 0 Then
        consoWs.Range(consoWs.Cells(3, 1), consoWs.Cells(totalOut + 2, 10)).Value = outArr
        consoWs.Range(consoWs.Cells(3, 10), consoWs.Cells(totalOut + 2, 10)).NumberFormat = "dd/mm/yyyy"
    End If

    Application.StatusBar = False
    Application.ScreenUpdating = True
    MsgBox "RefreshMK026_Recent Complete!" & vbCrLf & _
           "- Updated " & nStyles & " style(s) (" & newCount & " operation rows) from last " & lookbackDays & " days." & vbCrLf & _
           "Save this workbook and click Refresh in the SAM Saving web tool.", vbInformation
    Exit Sub

Fail:
    Application.StatusBar = False
    Application.ScreenUpdating = True
    On Error Resume Next
    If Not rs Is Nothing Then If rs.State = 1 Then rs.Close
    If Not conn3 Is Nothing Then If conn3.State = 1 Then conn3.Close
    If Not conn1 Is Nothing Then If conn1.State = 1 Then conn1.Close
    MsgBox "RefreshMK026_Recent failed: " & Err.Description, vbCritical
End Sub

' ============================================================
' Step 4 (Option C Archive): Step4_SyncIELibraryFromFolder
'   Reads all per-style *.tsv files from the shared folder
'   (data\sam_saving\additions\) written by the SAM Saving web
'   tool, deduplicates by GxCode (newest Saved Date wins, then
'   lowest MK026 SAM), and writes a clean read-only archive
'   sheet "IE Saved Library" inside SAM Saving Template.xlsm.
'
'   Note: The shared folder remains the live multi-user source
'   of truth. Only 1 person (Supervisor/Admin) runs this sync
'   periodically so Excel never blocks daily IE work.
' ============================================================
Sub Step4_SyncIELibraryFromFolder()
    Dim fd As FileDialog
    Dim folderPath As String, fn As String, fullPath As String
    Dim fNum As Integer, lineTxt As String, parts As Variant
    Dim dict As Object, rec As Variant, prev As Variant
    Dim codeKey As String, newDate As String, prevDate As String
    Dim newSam As Double, prevSam As Double
    Dim ws As Worksheet, outArr() As Variant, keys As Variant
    Dim i As Long, j As Long, fileCount As Long, totalCodes As Long
    Dim ctrlWs As Worksheet
    Dim defaultPath As String

    On Error GoTo Fail

    ' Read folder path from "Control Sheet" cell A1 (no popup if valid)
    Set ctrlWs = GetOrCreateWs("Control Sheet")
    folderPath = Trim(NzStrSS(ctrlWs.Range("A1").Value))
    If folderPath <> "" Then
        If Right$(folderPath, 1) = "\" Then folderPath = Left$(folderPath, Len(folderPath) - 1)
        If Dir(folderPath, vbDirectory) = "" Then folderPath = ""
    End If

    ' Only prompt if Control Sheet!A1 is blank or folder not found; save selection back to A1
    If folderPath = "" Then
        defaultPath = ThisWorkbook.Path & "\sam_saving\additions"
        Set fd = Application.FileDialog(msoFileDialogFolderPicker)
        fd.Title = "Select shared folder: data\sam_saving\additions (will be saved to Control Sheet!A1)"
        If Dir(defaultPath, vbDirectory) <> "" Then fd.InitialFileName = defaultPath & "\"
        If fd.Show <> -1 Then Exit Sub
        folderPath = fd.SelectedItems(1)
        ctrlWs.Range("A1").Value = folderPath
    End If
    If Right$(folderPath, 1) <> "\" Then folderPath = folderPath & "\"

    Application.ScreenUpdating = False
    Application.StatusBar = "Syncing IE Saved Library from " & folderPath & "..."

    Set dict = CreateObject("Scripting.Dictionary")
    fileCount = 0

    fn = Dir(folderPath & "*.tsv")
    Do While fn <> ""
        fileCount = fileCount + 1
        fullPath = folderPath & fn
        fNum = FreeFile
        Open fullPath For Input As #fNum
        If Not EOF(fNum) Then Line Input #fNum, lineTxt ' skip header row
        Do While Not EOF(fNum)
            Line Input #fNum, lineTxt
            If Trim(lineTxt) <> "" Then
                parts = Split(lineTxt, vbTab)
                If UBound(parts) >= 12 Then
                    codeKey = UCase(CleanGxCodeSS(CStr(parts(1))))
                    If codeKey <> "" Then
                        newDate = Trim(CStr(parts(9)))
                        newSam = Val(parts(6))
                        If Not dict.Exists(codeKey) Then
                            dict.Add codeKey, parts
                        Else
                            prev = dict(codeKey)
                            prevDate = Trim(CStr(prev(9)))
                            prevSam = Val(prev(6))
                            If newDate > prevDate Or (newDate = prevDate And newSam < prevSam) Then
                                dict(codeKey) = parts
                            End If
                        End If
                    End If
                End If
            End If
        Loop
        Close #fNum
        fn = Dir()
    Loop

    Set ws = GetOrCreateWs("IE Saved Library")
    ws.Cells.Clear
    ws.Range("A1").Value = "IE Saved Library (Synced from shared folder - do not edit manually)"
    ws.Range("A1").Font.Bold = True
    ws.Range("H1").Value = "Last synced: " & Format(Now, "dd/mm/yyyy hh:nn")
    ws.Range("H1").Font.Italic = True

    ws.Range("A2:M2").Value = Array("Department", "GxCode", "Opn Name", "Machine", "Type", _
                                    "Version A SAM", "MK026 SAM", "Saving Delta", "Saving %", _
                                    "Saved Date", "Saved By", "Source Style", "Remark")
    ws.Range("A2:M2").Font.Bold = True
    ws.Range("A2:M2").Interior.Color = RGB(221, 235, 247)

    totalCodes = dict.Count
    If totalCodes > 0 Then
        keys = dict.Keys
        ReDim outArr(1 To totalCodes, 1 To 13)
        For i = 1 To totalCodes
            rec = dict(keys(i - 1))
            For j = 1 To 13
                If j >= 6 And j <= 9 Then
                    outArr(i, j) = Val(rec(j - 1))
                Else
                    outArr(i, j) = CStr(rec(j - 1))
                End If
            Next j
        Next i
        ws.Range(ws.Cells(3, 1), ws.Cells(totalCodes + 2, 13)).Value = outArr
        ws.Range(ws.Cells(3, 6), ws.Cells(totalCodes + 2, 8)).NumberFormat = "0.0000"
        ws.Range(ws.Cells(3, 9), ws.Cells(totalCodes + 2, 9)).NumberFormat = "0.0"
    End If

    ws.Columns.AutoFit
    Application.StatusBar = False
    Application.ScreenUpdating = True

    MsgBox "Sync Complete!" & vbCrLf & _
           "- Read " & fileCount & " style addition file(s)" & vbCrLf & _
           "- Synced " & totalCodes & " unique IE-saved code(s) into sheet 'IE Saved Library'.", vbInformation
    Exit Sub

Fail:
    Application.StatusBar = False
    Application.ScreenUpdating = True
    On Error Resume Next
    Close #fNum
    MsgBox "Step4_SyncIELibraryFromFolder failed: " & Err.Description, vbCritical
End Sub

' ============================================================
' Batched DB3 check (only needs StyleNo presence in MK026)
' ============================================================
Private Sub CheckDB3(conn As Object, styles() As String, nStyles As Long, foundDB3 As Object)
    Dim i As Long, j As Long, inList As String, sql As String, rs As Object, sk As String
    For i = 1 To nStyles Step 100
        j = IIf(i + 99 <= nStyles, i + 99, nStyles)
        inList = BuildInList(styles, i, j)
        sql = "SELECT DISTINCT StyleNo FROM tbSczzdGxMain WHERE StyleNo IN (" & inList & ")"
        Set rs = conn.Execute(sql)
        Do While Not rs.EOF
            sk = UCase(Trim(NzStrSS(rs.Fields("StyleNo").Value)))
            If sk <> "" Then foundDB3(sk) = True
            rs.MoveNext
        Loop
        rs.Close
        DoEvents
    Next i
End Sub

' ============================================================
' Batched DB1 query (CrystalMartinReport -> MK023 / Version A)
' ============================================================
Private Sub QueryDB1(conn As Object, styles() As String, nStyles As Long, foundDB1 As Object, opsColl As Collection)
    Dim i As Long, j As Long, inList As String, sql As String, rs As Object
    Dim st As String, sk As String, opNo As String, gxCode As String, gxName As String, mach As String, gxType As String
    For i = 1 To nStyles Step 80
        j = IIf(i + 79 <= nStyles, i + 79, nStyles)
        inList = BuildInList(styles, i, j)
        sql = _
        "SELECT t.StyleNo, d.GxNO, d.GxCode, d.GxName, d.VieKind, d.GxType, d.SamValue " & _
        "FROM tb_stylegxDetail d " & _
        "INNER JOIN ( " & _
        "  SELECT sid, StyleNo FROM ( " & _
        "    SELECT sid, StyleNo, EffDate, ROW_NUMBER() OVER (PARTITION BY StyleNo ORDER BY EffDate DESC, sid DESC) rn " & _
        "    FROM tb_stylegxMain WHERE StyleNo IN (" & inList & ") " & _
        "  ) x WHERE rn = 1 " & _
        ") t ON d.cnid = t.sid " & _
        "ORDER BY t.StyleNo, d.GxNO"
        Set rs = conn.Execute(sql)
        Do While Not rs.EOF
            st = Trim(NzStrSS(rs.Fields("StyleNo").Value))
            sk = UCase(st)
            opNo = NzStrSS(rs.Fields("GxNO").Value)
            gxCode = NzStrSS(rs.Fields("GxCode").Value)
            If Not IsExcludedOpSS(opNo, gxCode) Then
                gxCode = CleanGxCodeSS(gxCode)
                gxName = CleanOpNameSS(NzStrSS(rs.Fields("GxName").Value))
                mach = Trim(NzStrSS(rs.Fields("VieKind").Value))
                gxType = Trim(NzStrSS(rs.Fields("GxType").Value))
                opsColl.Add Array(st, opNo, gxCode, gxName, mach, gxType, GetDeptSS(gxType), rs.Fields("SamValue").Value, "DB1")
                foundDB1(sk) = IIf(foundDB1.Exists(sk), foundDB1(sk) + 1, 1)
            End If
            rs.MoveNext
        Loop
        rs.Close
        DoEvents
    Next i
End Sub

' ============================================================
' Batched DB2 query (Costing -> [192.168.36.79].[CMP].dbo.STMS_Info)
' ============================================================
Private Sub QueryDB2(conn As Object, styles() As String, nStyles As Long, foundDB2 As Object, opsColl As Collection)
    Dim i As Long, j As Long, inList As String, sql As String, rs As Object
    Dim st As String, sk As String, opNo As String, gxCode As String, gxName As String, mach As String, gxType As String
    For i = 1 To nStyles Step 80
        j = IIf(i + 79 <= nStyles, i + 79, nStyles)
        inList = BuildInList(styles, i, j)
        sql = _
        "SELECT t2.StyleNo, t3.OperationNo, t3.OperationName, t3.BaseSAM, t4.CM, t3.Machine " & _
        "FROM (SELECT StyleNo, MAX(IEDDate) AS maxieddate " & _
        "      FROM [192.168.36.79].[CMP].dbo.[STMS_Info] " & _
        "      WHERE StyleNo IN (" & inList & ") GROUP BY StyleNo) t1 " & _
        "LEFT JOIN [192.168.36.79].[CMP].dbo.STMS_Info t2 ON t1.StyleNo = t2.StyleNo AND t1.maxieddate = t2.IEDDate " & _
        "LEFT JOIN [192.168.36.79].[CMP].dbo.STMS_Item t3 ON t2.id = t3.InfoID " & _
        "LEFT JOIN [192.168.36.79].[MasterData].dbo.MD_OperationType t4 ON t3.OperationType = t4.gxtype " & _
        "ORDER BY t2.StyleNo, t3.OperationNo"
        Set rs = conn.Execute(sql)
        Do While Not rs.EOF
            st = Trim(NzStrSS(rs.Fields("StyleNo").Value))
            sk = UCase(st)
            opNo = NzStrSS(rs.Fields("OperationNo").Value)
            gxName = CleanOpNameSS(NzStrSS(rs.Fields("OperationName").Value))
            gxCode = CleanGxCodeSS(NzStrSS(rs.Fields("OperationName").Value))
            If Not IsExcludedOpSS(opNo, gxCode) Then
                mach = Trim(NzStrSS(rs.Fields("Machine").Value))
                gxType = Trim(NzStrSS(rs.Fields("CM").Value))
                opsColl.Add Array(st, opNo, gxCode, gxName, mach, gxType, GetDeptSS(gxType), rs.Fields("BaseSAM").Value, "DB2")
                foundDB2(sk) = IIf(foundDB2.Exists(sk), foundDB2(sk) + 1, 1)
            End If
            rs.MoveNext
        Loop
        rs.Close
        DoEvents
    Next i
End Sub

' ============================================================
' Helpers
' ============================================================
Private Function OpenPlanConn() As Object
    Dim c As Object, cs As String
    Set c = CreateObject("ADODB.Connection")
    c.CommandTimeout = 300
    c.ConnectionTimeout = 30
    If PLAN_UID <> "" Then
        cs = "DRIVER=SQL Server;SERVER=" & PLAN_SERVER & ";DATABASE=" & PLAN_DB & ";UID=" & PLAN_UID & ";PWD=" & PLAN_PWD & ";"
    Else
        cs = "DRIVER=SQL Server;SERVER=" & PLAN_SERVER & ";DATABASE=" & PLAN_DB & ";Trusted_Connection=Yes;"
    End If
    c.Open cs
    Set OpenPlanConn = c
End Function

Private Function OpenMainConn(ByVal dbName As String) As Object
    Dim c As Object
    Set c = CreateObject("ADODB.Connection")
    c.CommandTimeout = 300
    c.ConnectionTimeout = 30
    c.Open "DRIVER=SQL Server;SERVER=" & MAIN_SERVER & ";UID=" & MAIN_UID & ";PWD=" & MAIN_PWD & ";DATABASE=" & dbName
    Set OpenMainConn = c
End Function

Private Function BuildInList(arr() As String, ByVal idxFrom As Long, ByVal idxTo As Long) As String
    Dim i As Long, s As String
    For i = idxFrom To idxTo
        If i > idxFrom Then s = s & ","
        s = s & "'" & Replace(arr(i), "'", "''") & "'"
    Next i
    BuildInList = s
End Function

Private Function IsExcludedOpSS(ByVal opNo As String, ByVal gxCode As String) As Boolean
    Select Case UCase(Trim(gxCode))
        Case "FQWPC", "TCPSEW", "RECIVE", "TFPSEW", "REFPAC", "PQCLH004", _
             "BOCRMNG", "BMQC01", "BMQC02", "BMQC03", "BOCDMNG", "NSETSDCC0010", _
             "NSETSDCC0014", "BMQC006", "BCQC01", "TFPSEWC", "PQCLH002C", _
             "TFPSEWC1", "TFPSEWC2", "TFPSEWC3"
            IsExcludedOpSS = True: Exit Function
    End Select
    Select Case Trim(opNo)
        Case "28", "29", "30", "106", "109", "121", "122", "123", "124", "125", _
             "161", "165", "166", "167", "170", "171", "180", "191", "350"
            IsExcludedOpSS = True: Exit Function
    End Select
End Function

Private Function GetDeptSS(ByVal gxType As String) As String
    Select Case UCase(Trim(gxType))
        Case "S", "B", "S2": GetDeptSS = "Sewing"
        Case "C", "C1", "C2", "C3", "C4", "H", "H1", "PP": GetDeptSS = "Cutting"
        Case "M", "M1", "M2": GetDeptSS = "Moulding"
        Case "I": GetDeptSS = "Quality"
        Case "F", "F1": GetDeptSS = "Packing/Iron"
        Case "PUR", "PUR2": GetDeptSS = "PUR"
        Case "T": GetDeptSS = "Strap"
        Case Else: GetDeptSS = ""
    End Select
End Function

Private Function CleanGxCodeSS(ByVal txt As String) As String
    Dim i As Long, ch As String, res As String
    For i = 1 To Len(txt)
        ch = Mid$(txt, i, 1)
        If ch Like "[A-Za-z0-9]" Then res = res & ch
    Next i
    CleanGxCodeSS = res
End Function

Private Function CleanOpNameSS(ByVal txt As String) As String
    Dim i As Long, ch As String, res As String, code As Long
    txt = Replace(txt, "?", "")
    For i = 1 To Len(txt)
        ch = Mid$(txt, i, 1)
        code = AscW(ch)
        If (code >= 48 And code <= 57) Or (code >= 65 And code <= 90) Or (code >= 97 And code <= 122) _
        Or ch = " " Or ch = "+" Or ch = "-" Or ch = "*" Or ch = "/" Or ch = "&" _
        Or ch = "(" Or ch = ")" Or ch = "," Or ch = "." Or ch = ":" Then
            res = res & ch
        End If
    Next i
    Do While InStr(res, "  ") > 0: res = Replace(res, "  ", " "): Loop
    CleanOpNameSS = Trim(res)
End Function

Private Function OpNoValSS(v As Variant) As Variant
    If IsNumeric(v) And Len(v) > 0 Then OpNoValSS = Val(v) Else OpNoValSS = v
End Function

Private Function NzStrSS(v As Variant) As String
    If IsNull(v) Or IsEmpty(v) Then NzStrSS = "" Else NzStrSS = CStr(v)
End Function

Private Function GetOrCreateWs(ByVal nm As String) As Worksheet
    On Error Resume Next
    Set GetOrCreateWs = ThisWorkbook.Sheets(nm)
    On Error GoTo 0
    If GetOrCreateWs Is Nothing Then
        Set GetOrCreateWs = ThisWorkbook.Sheets.Add(After:=ThisWorkbook.Sheets(ThisWorkbook.Sheets.Count))
        GetOrCreateWs.Name = nm
    End If
End Function
