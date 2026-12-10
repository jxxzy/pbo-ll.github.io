using Microsoft.ML.Data;
public sealed class TemperatureData
{
    [LoadColumn(0)] public float Temperature { get; set; }
    [LoadColumn(1)] public string Label { get; set; } = "";
}
public sealed class TemperaturePrediction
{
    [ColumnName("PredictedLabel")] public string Prediction { get; set; } = "";
}
