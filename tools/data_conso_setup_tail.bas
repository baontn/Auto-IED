Private Sub AddQuery(ByVal nm As String, ByVal fm As String)
    Dim q As WorkbookQuery
    For Each q In ThisWorkbook.Queries
        If q.Name = nm Then q.Delete: Exit For
    Next q
    ThisWorkbook.Queries.Add Name:=nm, Formula:=fm
End Sub

Private Function SheetByName(ByVal nm As String) As Worksheet
    Dim ws As Worksheet
    For Each ws In ThisWorkbook.Worksheets
        If ws.Name = nm Then Set SheetByName = ws: Exit Function
    Next ws
    Set ws = ThisWorkbook.Worksheets.Add(After:=ThisWorkbook.Worksheets(ThisWorkbook.Worksheets.Count))
    ws.Name = nm
    Set SheetByName = ws
End Function

Public Sub Step1_AddQueries()
    Dim ws As Worksheet, lo As ListObject
    AddQuery "PlanDaily", Q_PlanDaily()
    AddQuery "DataConso", Q_DataConso()
    AddQuery "MissingStyles", Q_MissingStyles()
    Set ws = SheetByName("Sheet2")
    If ws.ListObjects.Count = 0 Then
        ws.Range("A1").Value = "MachineCode": ws.Range("B1").Value = "MachineName"
        Set lo = ws.ListObjects.Add(xlSrcRange, ws.Range("A1:B2"), , xlYes)
        lo.Name = "Sheet2Table"
    End If
    MsgBox "Queries added (Data > Queries & Connections)." & vbCrLf & _
           "1) Paste the machine lookup into Sheet2Table (A = MachineCode, B = MachineName)." & vbCrLf & _
           "2) File > Options > Query Options > Current Workbook > Privacy: tick 'Ignore the Privacy Levels'." & vbCrLf & _
           "3) Run Step2_LoadResults.", vbInformation
End Sub

Private Sub LoadToSheet(ByVal qName As String, ByVal sheetName As String)
    Dim ws As Worksheet, lo As ListObject
    Set ws = SheetByName(sheetName)
    For Each lo In ws.ListObjects
        lo.Delete
    Next lo
    ws.Cells.Clear
    Set lo = ws.ListObjects.Add(SourceType:=0, _
        Source:="OLEDB;Provider=Microsoft.Mashup.OleDb.1;Data Source=$Workbook$;Location=" & qName & ";Extended Properties=""""", _
        Destination:=ws.Range("A1"))
    With lo.QueryTable
        .CommandType = xlCmdSql
        .CommandText = Array("SELECT * FROM [" & qName & "]")
        .RowNumbers = False
        .FillAdjacentFormulas = False
        .PreserveFormatting = True
        .RefreshOnFileOpen = False
        .BackgroundQuery = False
        .RefreshStyle = xlInsertDeleteCells
        .SavePassword = False
        .SaveData = True
        .AdjustColumnWidth = True
        .Refresh BackgroundQuery:=False
    End With
    lo.Name = qName
End Sub

Public Sub Step2_LoadResults()
    LoadToSheet "PlanDaily", "Plan"
    LoadToSheet "DataConso", "Data Conso"
    LoadToSheet "MissingStyles", "Missing Styles"
    MsgBox "Done. Next time use Data > Refresh All.", vbInformation
End Sub
