Attribute VB_Name = "GetNewStyleVerA"
Option Explicit

' ============================================================
' GetNewStyleVersionA
'   Loads Version A (Original SAM) operations from
'   CrystalMartinReport (tb_stylegxMain / tb_stylegxDetail)
'   for new style(s) listed in sheet "New Styles" column A.
'
'   - Appends new style rows to sheet "Data Conso" WITHOUT
'     clearing existing styles (replaces rows if a style
'     already exists in "Data Conso").
'   - Also writes a clean copy to sheet "New Style Ops" so
'     IE can optionally import just the new style into the
'     SAM Saving web tool.
'   - Uses the exact same cleaning & exclusion rules as
'     GetDataConso2 (CleanGxCode, CleanOperationName,
'     IsExcludedOperation, GetDepartment).
' ============================================================

Sub GetNewStyleVersionA()

    Dim srcWs As Worksheet, consoWs As Worksheet, newWs As Worksheet
    Dim conn As Object, rs As Object
    Dim styles() As String, seen As Object
    Dim r As Long, lastRow As Long, styleCount As Long, i As Long
    Dim s As String, sql As String
    Dim outRow As Long, newRow As Long, totalAdded As Long
    Dim gxNo As String, gxCode As String, gxName As String
    Dim vieKind As String, gxType As String, dept As String
    Dim samVal As Variant

    On Error GoTo CleanFail
    Application.ScreenUpdating = False

    Set srcWs = GetOrCreateSheetNS("New Styles")
    lastRow = srcWs.Cells(srcWs.Rows.Count, 1).End(xlUp).Row
    Set seen = CreateObject("Scripting.Dictionary")

    styleCount = 0
    For r = 1 To lastRow
        s = Trim(NzStrNS(srcWs.Cells(r, 1).Value))
        If s <> "" And UCase(s) <> "STYLENO" And UCase(s) <> "STYLE NO" And Not seen.Exists(UCase(s)) Then
            seen.Add UCase(s), True
            styleCount = styleCount + 1
            ReDim Preserve styles(1 To styleCount)
            styles(styleCount) = s
        End If
    Next r

    If styleCount = 0 Then
        MsgBox "Paste one or more Style No into sheet 'New Styles' column A first.", vbExclamation
        GoTo CleanExit
    End If

    Set consoWs = GetOrCreateSheetNS("Data Conso")
    If Trim(NzStrNS(consoWs.Cells(2, 1).Value)) = "" Then
        consoWs.Range("H1").Value = "Version A"
        consoWs.Range("I1").Value = "MK026"
        consoWs.Range("A2:J2").Value = Array("StyleNo", "OperationNo", "GxCode", "Opn Name", "Machine", "Type", "Department", "BaseSAM", "BaseSAM", "MK026 Eff date")
        consoWs.Range("A2:J2").Font.Bold = True
    End If

    Set newWs = GetOrCreateSheetNS("New Style Ops")
    newWs.Cells.Clear
    newWs.Range("A1:H1").Value = Array("StyleNo", "OperationNo", "GxCode", "Opn Name", "Machine", "Type", "Department", "BaseSAM")
    newWs.Rows(1).Font.Bold = True
    newRow = 2

    Set conn = CreateObject("ADODB.Connection")
    conn.CommandTimeout = 300
    conn.ConnectionTimeout = 30
    conn.Open "DRIVER=SQL Server;SERVER=192.168.48.34;UID=etsrp;PWD=123456;DATABASE=CrystalMartinReport"

    outRow = consoWs.Cells(consoWs.Rows.Count, 1).End(xlUp).Row + 1
    If outRow < 3 Then outRow = 3

    For i = 1 To styleCount
        Application.StatusBar = "Loading Version A: " & i & " / " & styleCount & "  " & styles(i)

        sql = _
        "SELECT t.StyleNo, d.GxNO, d.GxCode, d.GxName, d.VieKind, d.GxType, d.SamValue " & _
        "FROM tb_stylegxDetail d " & _
        "INNER JOIN ( " & _
        "    SELECT sid, StyleNo FROM ( " & _
        "        SELECT sid, StyleNo, Version, EffDate, " & _
        "               ROW_NUMBER() OVER (PARTITION BY StyleNo, Version ORDER BY EffDate DESC, sid DESC) rn " & _
        "        FROM tb_stylegxMain " & _
        "    ) x " & _
        "    WHERE rn = 1 AND StyleNo = '" & Replace(styles(i), "'", "''") & "' AND Version = 'A' " & _
        ") t ON d.cnid = t.sid " & _
        "ORDER BY d.GxNO"

        Set rs = conn.Execute(sql)
        Do While Not rs.EOF
            gxNo = NzStrNS(rs.Fields("GxNO").Value)
            gxCode = NzStrNS(rs.Fields("GxCode").Value)

            If Not IsExcludedOpNS(gxNo, gxCode) Then
                gxCode = CleanGxCodeNS(gxCode)
                gxName = CleanOpNameNS(NzStrNS(rs.Fields("GxName").Value))
                vieKind = NzStrNS(rs.Fields("VieKind").Value)
                gxType = NzStrNS(rs.Fields("GxType").Value)
                dept = GetDeptNS(gxType)
                samVal = rs.Fields("SamValue").Value

                ' Append to Data Conso
                consoWs.Cells(outRow, 1).Value = styles(i)
                consoWs.Cells(outRow, 2).Value = OpNoValNS(gxNo)
                consoWs.Cells(outRow, 3).Value = gxCode
                consoWs.Cells(outRow, 4).Value = gxName
                consoWs.Cells(outRow, 5).Value = vieKind
                consoWs.Cells(outRow, 6).Value = gxType
                consoWs.Cells(outRow, 7).Value = dept
                consoWs.Cells(outRow, 8).Value = samVal
                outRow = outRow + 1

                ' Write to New Style Ops
                newWs.Cells(newRow, 1).Value = styles(i)
                newWs.Cells(newRow, 2).Value = OpNoValNS(gxNo)
                newWs.Cells(newRow, 3).Value = gxCode
                newWs.Cells(newRow, 4).Value = gxName
                newWs.Cells(newRow, 5).Value = vieKind
                newWs.Cells(newRow, 6).Value = gxType
                newWs.Cells(newRow, 7).Value = dept
                newWs.Cells(newRow, 8).Value = samVal
                newRow = newRow + 1

                totalAdded = totalAdded + 1
            End If

            rs.MoveNext
        Loop
        rs.Close
        DoEvents
    Next i

    conn.Close
    newWs.Columns.AutoFit

    MsgBox "Done! Loaded " & totalAdded & " Version A operation row(s) for " & styleCount & " style(s)." & vbCrLf & _
           "Save this workbook and click Refresh in SAM Saving.", vbInformation

CleanExit:
    Application.StatusBar = False
    Application.ScreenUpdating = True
    Exit Sub

CleanFail:
    Application.StatusBar = False
    Application.ScreenUpdating = True
    On Error Resume Next
    If Not conn Is Nothing Then If conn.State = 1 Then conn.Close
    MsgBox "GetNewStyleVersionA stopped: " & Err.Description, vbCritical

End Sub

Private Function IsExcludedOpNS(ByVal opNo As String, ByVal gxCode As String) As Boolean
    Select Case UCase(Trim(gxCode))
        Case "FQWPC", "TCPSEW", "RECIVE", "TFPSEW", "REFPAC", "PQCLH004", _
             "BOCRMNG", "BMQC01", "BMQC02", "BMQC03", "BOCDMNG", "NSETSDCC0010", _
             "NSETSDCC0014", "BMQC006", "BCQC01", "TFPSEWC", "PQCLH002C", _
             "TFPSEWC1", "TFPSEWC2", "TFPSEWC3"
            IsExcludedOpNS = True: Exit Function
    End Select
    Select Case Trim(opNo)
        Case "28", "29", "30", "106", "109", "121", "122", "123", "124", "125", _
             "161", "165", "166", "167", "170", "171", "180", "191", "350"
            IsExcludedOpNS = True: Exit Function
    End Select
End Function

Private Function GetDeptNS(ByVal gxType As String) As String
    Select Case UCase(Trim(gxType))
        Case "S", "B", "S2": GetDeptNS = "Sewing"
        Case "C", "C1", "C2", "C3", "C4", "H", "H1", "PP": GetDeptNS = "Cutting"
        Case "M", "M1", "M2": GetDeptNS = "Moulding"
        Case "I": GetDeptNS = "Quality"
        Case "F", "F1": GetDeptNS = "Packing/Iron"
        Case "PUR", "PUR2": GetDeptNS = "PUR"
        Case "T": GetDeptNS = "Strap"
        Case Else: GetDeptNS = ""
    End Select
End Function

Private Function CleanGxCodeNS(ByVal txt As String) As String
    Dim i As Long, ch As String, res As String
    For i = 1 To Len(txt)
        ch = Mid$(txt, i, 1)
        If ch Like "[A-Za-z0-9]" Then res = res & ch
    Next i
    CleanGxCodeNS = res
End Function

Private Function CleanOpNameNS(ByVal txt As String) As String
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
    CleanOpNameNS = Trim(res)
End Function

Private Function OpNoValNS(v As Variant) As Variant
    If IsNumeric(v) And Len(v) > 0 Then OpNoValNS = Val(v) Else OpNoValNS = v
End Function

Private Function NzStrNS(v As Variant) As String
    If IsNull(v) Or IsEmpty(v) Then NzStrNS = "" Else NzStrNS = CStr(v)
End Function

Private Function GetOrCreateSheetNS(ByVal nm As String) As Worksheet
    On Error Resume Next
    Set GetOrCreateSheetNS = ThisWorkbook.Sheets(nm)
    On Error GoTo 0
    If GetOrCreateSheetNS Is Nothing Then
        Set GetOrCreateSheetNS = ThisWorkbook.Sheets.Add(After:=ThisWorkbook.Sheets(ThisWorkbook.Sheets.Count))
        GetOrCreateSheetNS.Name = nm
    End If
End Function
