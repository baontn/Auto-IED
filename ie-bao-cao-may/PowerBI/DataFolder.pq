// Power Query: create a parameter named DataFolder (Home > Manage parameters > New), type Text, e.g. \\server\share\data  (the SAME folder the tools use; the CSV files are in its powerbi subfolder).
"\\server\share\data" meta [IsParameterQuery = true, Type = "Text", IsParameterQueryRequired = true]
