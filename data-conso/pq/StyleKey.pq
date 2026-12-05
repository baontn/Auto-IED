// Function: comparison key of a style (trim + upper case, like SQL Server's case-insensitive match)
(s as nullable text) as text => if s = null then "" else Text.Upper(Text.Trim(s))
