using Microsoft.ML;
var csv = args.Length > 0 ? args[0] : Path.Combine(AppContext.BaseDirectory, "temperature_data.csv");
var output = args.Length > 1 ? args[1] : Path.GetFullPath("TemperatureModel.zip");
var context = new MLContext(seed: 42);
var data = context.Data.LoadFromTextFile<TemperatureData>(csv, hasHeader:true, separatorChar:',');
var rows = context.Data.CreateEnumerable<TemperatureData>(data, false).ToArray();
if (rows.Length < 10 || rows.Any(x => !float.IsFinite(x.Temperature) || x.Label is not ("Normal" or "Danger")) ||
    rows.Select(x => x.Label).Distinct().Count() != 2) throw new InvalidDataException("Dataset tidak valid.");
var split = context.Data.TrainTestSplit(data, testFraction:0.2, seed:42);
var pipeline = context.Transforms.Conversion.MapValueToKey("Label")
    .Append(context.Transforms.Concatenate("Features", "Temperature"))
    .Append(context.Transforms.NormalizeMeanVariance("Features"))
    .Append(context.MulticlassClassification.Trainers.SdcaMaximumEntropy())
    .Append(context.Transforms.Conversion.MapKeyToValue("PredictedLabel"));
var evaluated = pipeline.Fit(split.TrainSet);
var metrics = context.MulticlassClassification.Evaluate(evaluated.Transform(split.TestSet));
Console.WriteLine($"Dataset: {rows.Length}; holdout micro={metrics.MicroAccuracy:P2}; macro={metrics.MacroAccuracy:P2}");
var final = pipeline.Fit(data);
context.Model.Save(final, data.Schema, output);
var loaded = context.Model.Load(output, out _);
using var engine = context.Model.CreatePredictionEngine<TemperatureData,TemperaturePrediction>(loaded);
foreach (var temp in new[] { 25.5f, 30.5f, 35.0f, 38.5f, 44f })
    Console.WriteLine($"{temp}: {engine.Predict(new TemperatureData { Temperature = temp }).Prediction}");
if (engine.Predict(new TemperatureData {Temperature=25.5f}).Prediction != "Normal" ||
    engine.Predict(new TemperatureData {Temperature=44f}).Prediction != "Danger")
    throw new InvalidOperationException("Model smoke test gagal.");
Console.WriteLine($"Model tersimpan: {output}");
